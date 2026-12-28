import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { WebSocket } from "ws";
import { relay } from "./relay.mjs";

const key = () => randomBytes(32).toString("hex");
async function start(t) {
	const token = key();
	const server = relay(token);
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => server.close());
	const url = `http://127.0.0.1:${server.address().port}`;
	function dial(role, route, auth = token) {
		const headers = { "X-BR-Route": route };
		if (role === "host") headers.Authorization = `Bearer ${auth}`;
		const ws = new WebSocket(`${url}/v1/${role}`, { headers });
		t.after(() => ws.terminate());
		return ws;
	}
	return { url, dial };
}
test("health and access boundaries", { timeout: 5000 }, async (t) => {
	const { url, dial } = await start(t);
	assert.equal((await fetch(`${url}/healthz`)).status, 204);
	assert.equal((await fetch(`${url}/`)).status, 404);
	await assert.rejects(once(dial("host", key(), key()), "open"), /403/);
	await assert.rejects(once(dial("client", key()), "open"), /403/);
});
test("routes pair exactly once and relay binary frames in both directions", {
	timeout: 5000,
}, async (t) => {
	const { dial } = await start(t);
	const route = key();
	const host = dial("host", route);
	await once(host, "open");
	const ready = once(host, "message");
	const client = dial("client", route);
	await Promise.all([ready, once(client, "message")]);
	await assert.rejects(once(dial("client", route), "open"), /403/);
	for (const [a, b] of [
		[host, client],
		[client, host],
	]) {
		const frame = randomBytes(1024);
		const read = once(b, "message");
		a.send(frame);
		assert.deepEqual((await read)[0], frame);
	}
	const closed = once(host, "close");
	client.close();
	await closed;
});

import { EventEmitter } from "node:events";
import { admissions, bucket } from "./limits.mjs";

test("bounded buckets and proxy trust", () => {
	const take = bucket(3, 0);
	assert.ok(take(2));
	assert.equal(take(2), false);
	assert.ok(take());
	const gate = admissions("10.0.0.2");
	const ip = "10.0.0.3";
	const connection = (peer, i) =>
		gate.accept(
			{ headers: { "x-real-ip": `192.168.1.${i}` } },
			Object.assign(new EventEmitter(), { remoteAddress: peer }),
		);
	for (let i = 1; i <= 48; i++) assert.ok(connection(ip, i));
	assert.equal(connection(ip, 49), false);
	assert.ok(connection("10.0.0.2", 49));
	for (let i = 0; i < 10; i++) assert.ok(gate.route("one"));
	assert.equal(gate.route("one"), false);
});
