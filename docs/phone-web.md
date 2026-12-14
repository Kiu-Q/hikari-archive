# Hikari on a phone

The web client runs in a phone browser and connects to the repository's local Hikari web server. Install dependencies and run `npm run start:web` on the computer hosting Hikari. Configure the chat and speech services you want to use before opening the web client. Keep the server on a network you trust and use a private HTTPS connection for access from another device. Do not expose model or agent service ports publicly.

The optional Telegram integration is separate from the web client. To use it, open the desktop application's Connection settings, review the data-sharing notice, and configure a dedicated bot for a single private user. Do not reuse a bot that is connected to another service.
