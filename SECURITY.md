# Public demo security and limitations

This is a **public, password-free hackathon demo**. Anyone with the address can read, change, and export the shared demo data or call its APIs. **Use fictional data only.** It is not appropriate for real patient, customer, lead or confidential data, and it is not production-ready or certified for healthcare use.

The prototype includes a basic Content Security Policy, no-sniff and referrer headers, anti-framing headers by default, limited request-body sizes, same-origin checks for browser writes, HTML escaping in the UI, parameterized SQL and CSV formula escaping. HTTPS hosting may additionally enable HSTS using `PUBLIC_HTTPS=true`. The Arena live preview may use `APP_ALLOW_EMBED=true` to allow its iframe; do not set that on a public deployment.

These measures do not provide authentication or stop direct external API calls (non-browser clients can forge an Origin header). There is no authorization, abuse protection, individual accountability, encryption at rest, comprehensive auditing, or security assessment. An open deployment can be altered or disrupted by anyone; do not consider the URL secret or the website secure for confidential data. Before a real deployment, add individually authenticated users, RBAC, production-grade infrastructure and monitoring, data retention and encryption controls, and have a professional security/compliance review.

Render free services use temporary local storage: data can be lost on restart, spin-down or deploy. Export only fictional demo data. See `HOW-TO-SHARE.md`.
