# Zi — your email assistant

Zi is a compact, local-first Gmail app for Windows, designed to fit in a small window. It shows real Gmail messages, can summarize them with Gemini on demand, and prepares editable reply suggestions. It never sends emails or creates Gmail drafts. The app includes light and dark themes and can be installed as a PWA; it is not yet a native Windows Widget.

## Requirements

- Node.js 20.12 or later.
- A Google Cloud project with the Gmail API enabled and OAuth credentials.
- A Gemini API key for summaries and reply suggestions.

No external npm packages are required.

## Set up Google OAuth

1. In Google Cloud Console, create a project and enable the **Gmail API**.
2. Configure the OAuth consent screen. For personal testing, use **Testing** mode and add your Gmail account as a test user.
3. Create an OAuth Client ID of type **Web application** and add this Authorized redirect URI:

   `http://localhost:4173/oauth/callback`

4. Copy the Client ID and Client secret into the local `.env` file. Do not publish or share them.

The app requests only the `gmail.readonly` scope. It loads up to 25 recent inbox messages from the last two days and does not change their Gmail state.

## Set up Gemini

1. Create an API key in Google AI Studio.
2. Set `GEMINI_API_KEY` in `.env`. The app uses `gemini-3.8-flash` by default; set `GEMINI_MODEL` to use another available model.

Before the first AI request in a session, the app asks for your consent. Email text is sent to Google Gemini only when you request a summary or reply suggestion. Review Google Gemini's terms and data-retention settings before using sensitive emails.

## Run on Windows

From PowerShell, in the project folder:

```powershell
Copy-Item .env.example .env
notepad .env
npm start
```

Fill in the values in `.env`, save the file, and run `npm start`. Then open `http://localhost:4173` in Edge or Chrome and select **Connect Gmail**. Do not use `127.0.0.1`; the OAuth redirect is configured for `localhost`.

To install Zi as an app, open the Edge/Chrome menu and choose **Install app**. The bottom navigation switches between Inbox, Important, Reply, and Saved. Selecting an email opens its full readable contents and AI actions in the existing panel; the inbox list does not visually mark the selected email. The local server must be running to access Gmail and Gemini.

## Privacy and limitations

- The server listens only on `127.0.0.1` and is not exposed to the network.
- OAuth tokens are held only in server memory and are lost when the server restarts. Reconnect Gmail after a restart.
- API keys are read from `.env`, which is ignored by Git. Never put secrets in source code or the browser.
- AI analysis uses email content only for the action you request and sends it to Google Gemini. Results are suggestions, not decisions.
- Reply drafts are editable and remain in the app. There is no endpoint or button for sending emails or saving drafts to Gmail.
- In OAuth **Testing** mode, Google may expire refresh tokens after seven days for these permissions; reconnect when needed.
- Publishing the app to other users may require Google's OAuth verification for the sensitive Gmail scope.

## Tests

Run the unit tests with:

```powershell
npm test
```
