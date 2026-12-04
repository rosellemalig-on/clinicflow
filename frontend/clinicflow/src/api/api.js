// ============================================================
// CORE HTTP CLIENT (USED BY EVERY FILE IN src/api/)
//
// Connects the React frontend to the Spring Boot backend.
// Default backend URL: http://localhost:8080/api
// (Can be overridden via VITE_API_URL in a .env file)
// ============================================================

const BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:8080/api").replace(/\/+$/, "");

async function request(method, path, body) {
  // Step 1: Build the full URL (e.g. http://localhost:8080/api/appointments)
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${BASE_URL}${cleanPath}`;

  const options = {
    method,
    headers: { Accept: "application/json" },
  };

  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  // Step 2: Send the HTTP request to Spring Boot
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error(
      `Unable to reach the ClinicFlow backend at ${BASE_URL}. Make sure Spring Boot is running.`,
    );
  }

  // Step 3: Parse the response body as JSON (if any)
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  // Step 4: If HTTP status is 4xx or 5xx, throw an Error with the backend message
  if (!response.ok) {
    const err = new Error(data?.message || data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
  put: (path, body) => request("PUT", path, body),
  patch: (path, body) => request("PATCH", path, body),
};

export default api;
