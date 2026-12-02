
export const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api";

const NAME_KEY = "interviewiq-user-name";
const PROFILE_IDS_KEY = "interviewiq-profile-ids";

function getProfileIds() {
  try {
    const value = JSON.parse(
      localStorage.getItem(PROFILE_IDS_KEY) || "{}"
    );

    return value && typeof value === "object" && !Array.isArray(value)
      ? value
      : {};
  } catch {
    return {};
  }
}

export function getUserName() {
  return localStorage.getItem(NAME_KEY) || "";
}

export function saveUserName(value) {
  const name = value.trim().replace(/\s+/g, " ");

  if (!name) return false;

  const profileIds = getProfileIds();
  const nameKey = name.toLocaleLowerCase();
  const previousName = getUserName().toLocaleLowerCase();

  let profileId = profileIds[nameKey];

  if (!profileId && previousName === nameKey) {
    profileId = localStorage.getItem("interviewiq-profile-id");
  }

  if (!profileId && Object.keys(profileIds).length === 0) {
    profileId = localStorage.getItem("interviewiq-profile-id");
  }

  if (!profileId) {
    profileId = crypto.randomUUID();
  }

  profileIds[nameKey] = profileId;

  localStorage.setItem(PROFILE_IDS_KEY, JSON.stringify(profileIds));
  localStorage.setItem("interviewiq-profile-id", profileId);
  localStorage.setItem(NAME_KEY, name);

  return true;
}

export function getProfileId() {
  const nameKey = getUserName().toLocaleLowerCase();

  let profileId =
    localStorage.getItem("interviewiq-profile-id") ||
    getProfileIds()[nameKey];

  if (!profileId) {
    profileId = crypto.randomUUID();
    localStorage.setItem("interviewiq-profile-id", profileId);
  }

  return profileId;
}
