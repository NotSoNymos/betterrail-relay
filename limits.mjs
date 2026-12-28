import { isIP } from "node:net";

export function bucket(capacity, perSecond) {
	let available = capacity,
		last = performance.now();
	return (cost = 1) => {
		const now = performance.now();
		available = Math.min(capacity, available + ((now - last) * perSecond) / 1000);
		last = now;
		if (available < cost) return false;
		available -= cost;
		return true;
	};
}

export function admissions(proxy) {
	const entries = new Map();
	const total = bucket(96, 12);
	const log = bucket(8, 1);
	function allow(key, capacity, rate) {
		const now = performance.now();
		if (!entries.has(key)) {
			if (entries.size >= 4096) {
				for (const [k, v] of entries) if (now - v.last > 60000) entries.delete(k);
				if (entries.size >= 4096) return false;
			}
			entries.set(key, { take: bucket(capacity, rate) });
		}
		const item = entries.get(key);
		item.last = now;
		return item.take();
	}
	const active = new Map();
	return {
		accept(req, socket) {
			const peer = socket.remoteAddress?.replace(/^::ffff:/, "");
			const addr =
				peer === proxy && isIP(proxy) && isIP(req.headers["x-real-ip"])
					? req.headers["x-real-ip"]
					: peer;
			const count = active.get(addr) ?? 0;
			if (count >= 48 || !allow(`ip:${addr}`, 48, 5) || !total()) return false;
			active.set(addr, count + 1);
			socket.once("close", () => {
				const left = active.get(addr) - 1;
				if (left) active.set(addr, left);
				else active.delete(addr);
			});
			return true;
		},
		route: (route) => allow(`route:${route}`, 10, 1),
		audit(event) {
			if (log()) console.info(JSON.stringify({ time: new Date().toISOString(), event }));
		},
	};
}
