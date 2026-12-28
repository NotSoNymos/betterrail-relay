# BetterRail Relay

Standalone Node sidecars outside the Bun workspace. The relay matches two outgoing WebSockets by an opaque 256-bit route. It authenticates host registrations, never terminates the inner TLS and cannot select a destination on the host. A compromised relay can observe metadata, block traffic or force reconnects.

Compose supports the existing external proxy network directly, or an optional TCP edge on that network forwarding only to a certificate-verified TLS listener on the LAN PC. The LAN certificate and inner device identities are independent. The edge never reads device keys or needs an engine volume.

The only production dependency is ws. Node tests use loopback. The relay never imports the agent, QR tooling or mobile client. Routes and registrations live only in memory.

R9.2 bounds address and route accounting, total upgrades, concurrent sockets, session lifetime, packet and byte rates. Only one exact configured proxy peer may supply X-Real-IP. Security events contain fixed labels and timestamps. Compose constrains process, memory, CPU and log usage. The runtime excludes package managers. Configure the external nginx limits separately.
