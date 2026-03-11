# GEMINI.md - Threads API Tester

## Project Overview
A full-stack demonstration and testing application for the **Threads Graph API** (Meta/Instagram). This project allows users to authenticate via Threads OAuth, fetch their profile information, view and manage their threads, track performance insights (analytics), and publish new content (text and images).

### Core Technologies
- **Frontend:** React 19, Vite, Vanilla CSS (in `index.css`).
- **Backend:** Express 5 (Node.js), HTTPS, `cookie-session` for auth, `axios` for API proxying.
- **API:** Threads Graph API (via `graph.threads.net`).
- **Authentication:** OAuth 2.0 with Threads.
- **Other Utilities:** `json-bigint` (to handle 64-bit Thread IDs safely).

---

## Architecture & Integration
The application consists of a React frontend that communicates with an Express backend. The backend acts as a secure proxy to handle OAuth flows and sensitive API requests to Threads, ensuring that access tokens remain server-side in encrypted sessions.

- **Authentication Flow:**
  - `GET /api/auth/login`: Redirects user to Threads OAuth page.
  - `GET /auth/threads/callback`: Handles the OAuth code exchange for short-lived and then long-lived access tokens.
- **Threads Interaction:**
  - The backend provides a set of `/api/threads/*` endpoints that map to Threads Graph API features (Profile, Posts, Insights, Publishing).
- **Security:**
  - **HTTPS Requirement:** The backend runs on HTTPS (port 8080) using local certificates in `certs/`. This is mandatory for Threads OAuth redirects.
  - **Session Management:** Uses `cookie-session` to store the `accessToken` and `userId`.

---

## Building and Running

### Prerequisites
1.  **Environment Variables:** Create a `.env` file in the root directory:
    ```env
    APP_ID=your_threads_app_id
    SECRET_KEY=your_threads_secret_key
    ```
2.  **SSL Certificates:** Ensure `certs/localhost.key` and `certs/localhost.cert` exist.

### Key Commands
- **Install Dependencies:**
  ```bash
  npm install
  ```
- **Development (Vite only):**
  ```bash
  npm run dev
  ```
  *Note: The frontend expects the backend to be available at `/api`, so running Vite alone may require a proxy configuration or running the full server.*
- **Build Frontend:**
  ```bash
  npm run build
  ```
- **Start Backend Server:**
  ```bash
  node server.js
  ```
  *The server will be available at `https://localhost:8080`.*

---

## Development Conventions

- **API Calls:** Use relative paths in the frontend (e.g., `/api/threads/profile`).
- **BigInt Safety:** Always use `json-bigint` when parsing responses from Threads, as Thread IDs exceed the safe integer limit in JavaScript.
- **Styling:** Follow the dark-mode, modern aesthetic defined in `src/index.css`.
- **Error Handling:** Backend logs detailed error responses from the Threads API; frontend displays user-friendly status messages.
- **Publishing:** Image publishing requires a publicly accessible URL and a ~5-second delay for processing on Meta's servers before final publication (handled in `server.js`).

## TODO / Future Enhancements
- [ ] Add support for Carousel (multiple images) publishing.
- [ ] Implement Webhook signature verification for deauthorization and data deletion callbacks.
- [ ] Add automated testing for core API proxy logic.

## Rules
- Always use Vietnamese for communication.
- Always use Vietnamese for code comments.