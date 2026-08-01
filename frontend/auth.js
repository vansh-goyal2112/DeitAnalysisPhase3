const AUTH_API_BASE =
  "https://dietanalysisfunctionvansh-etefbqh7d9dfcyb9.canadacentral-01.azurewebsites.net/api";

const TOKEN_STORAGE_KEY = "dietDashboardToken";
const USER_STORAGE_KEY = "dietDashboardUser";

function saveAuthentication(token, user) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify(user)
  );
}

function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

function getStoredUser() {
  const storedUser =
    localStorage.getItem(USER_STORAGE_KEY);

  if (!storedUser) {
    return null;
  }

  try {
    return JSON.parse(storedUser);
  } catch {
    return null;
  }
}

function clearAuthentication() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

async function registerUser(
  name,
  email,
  password
) {
  const response = await fetch(
    `${AUTH_API_BASE}/register`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name,
        email,
        password
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error ||
      data.message ||
      "Registration failed."
    );
  }

  saveAuthentication(
    data.token,
    data.user
  );

  return data;
}

async function loginUser(
  email,
  password
) {
  const response = await fetch(
    `${AUTH_API_BASE}/login`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email,
        password
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error ||
      data.message ||
      "Login failed."
    );
  }

  saveAuthentication(
    data.token,
    data.user
  );

  return data;
}

async function verifyCurrentUser() {
  const token = getStoredToken();

  if (!token) {
    return null;
  }

  const response = await fetch(
    `${AUTH_API_BASE}/me`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (!response.ok) {
    clearAuthentication();
    return null;
  }

  const data = await response.json();

  localStorage.setItem(
    USER_STORAGE_KEY,
    JSON.stringify(data.user)
  );

  return data.user;
}

function logoutUser() {
  clearAuthentication();
  window.location.href = "login.html";
}

async function protectDashboard() {
  const currentPage =
    window.location.pathname
      .split("/")
      .pop();

  const isLoginPage =
    currentPage === "login.html";

  const isRegisterPage =
    currentPage === "register.html";

  if (isLoginPage || isRegisterPage) {
    const token = getStoredToken();

    if (token) {
      const user = await verifyCurrentUser();

      if (user) {
        window.location.href = "index.html";
      }
    }

    return true;
  }

  const user = await verifyCurrentUser();

  if (!user) {
    window.location.href = "login.html";
    return false;
  }

  const loggedInUser =
    document.getElementById("loggedInUser");

  if (loggedInUser) {
    loggedInUser.textContent = user.name;
  }

  return true;
}