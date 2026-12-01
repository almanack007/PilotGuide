# PilotGuide for TranZact

PilotGuide is a Chrome toolbar extension and web setup hub. It browses available TranZact modules and guides users through two verified draft workflows: Purchase Order and Order Confirmation.

- [Web app](docs/index.html)
- [Chrome extension](extension/)
- [Knowledge repository](knowledge/)
- [Optional provider service](server/)

## Install the Chrome developer preview

1. Download this repository as a ZIP and extract it.
2. In desktop Chrome, open `chrome://extensions`, enable Developer mode and choose **Load unpacked**.
3. Select the extracted repository's **extension** folder. Chrome requests access to the TranZact app host so PilotGuide can follow the active screen across TranZact tabs.
4. Sign in on TranZact, choose **PilotGuide → Open guide**, then approve access with **Connect this tab**. PilotGuide uses the existing signed-in Chrome tab and asks to reconnect if you switch tabs. Start a guide in an approved test company. Auto is on by default. Use the Auto navigation switch to change to Manual. Auto handles navigation and pauses for document choices and saving.

Customer distribution should use the Chrome Web Store. A GitHub ZIP is for internal unpacked testing.

## Run the web app locally

With Node.js 20 or later, run `node server/server.mjs` and open `http://127.0.0.1:8787/`. The static web app is in `docs/` and can also be served by GitHub Pages from the default branch's `/docs` folder when Pages is enabled.

## Configure AI and voice

Copy `server/.env.example` to a private local environment file. Set the Chrome extension ID, OpenAI project API key and Deepgram key. The default model is `gpt-4.1-mini`. Set `OPENAI_MODEL` to override it. Start with `node --env-file=server/.env server/server.mjs`, then choose **Connect local service** in the extension.

- Known requests use local matching and screen rules with zero model calls. For an unmatched question, OpenAI receives the question and a small allowlist of workflow intents. Requests use `store: false` and cap generated output at 64 tokens.
- Deepgram transcribes up to 15 seconds of opt-in audio in English, Hindi or Marathi. The user reviews the transcript before asking. Spoken replies use a local browser voice when available.
- PilotGuide has no user database, transcript history or audio archive. The app doesn't send screenshots, account details or form values to the model. Questions and recordings sent to providers are subject to provider settings and terms.
- Keys stay on the local service or in a deployment secret manager. A shared HTTPS service requires authentication and rate limits before customer use.

[OpenAI API authentication](https://developers.openai.com/api/reference/overview/) · [Deepgram language support](https://developers.deepgram.com/docs/models-languages-overview)
