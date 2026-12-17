const API_ROOT = new URL("/afsp-api/", globalThis.location.origin);

export class ApiError extends Error {
  constructor(message, status = 0, detail = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function parseBody(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function get(endpoint, params = {}, signal) {
  const url = new URL(endpoint, API_ROOT);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(key, String(item));
    } else {
      url.searchParams.set(key, String(value));
    }
  }

  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json, text/plain" },
      signal,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("无法连接肯定句 API，请检查服务或网络。", 0, error);
  }

  const raw = await response.text();
  const data = parseBody(raw);
  if (!response.ok) {
    const detail = data?.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item?.msg ?? "参数错误").join("；")
      : typeof detail === "string"
        ? detail
        : typeof data === "string" && data
          ? data
          : `API 请求失败（${response.status}）`;
    throw new ApiError(message, response.status, data);
  }
  return data;
}


async function send(endpoint, method, body, token = "", signal) {
  const url = new URL(endpoint, API_ROOT);
  const headers = { Accept: "application/json, text/plain" };
  const options = { method, headers, signal };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new ApiError("无法连接肯定句 API，请检查服务或网络。", 0, error);
  }

  const raw = await response.text();
  const data = parseBody(raw);
  if (!response.ok) {
    const detail = data?.detail;
    const message = Array.isArray(detail)
      ? detail.map((item) => item?.msg ?? "参数错误").join("；")
      : typeof detail === "string"
        ? detail
        : typeof data === "string" && data
          ? data
          : `API 请求失败（${response.status}）`;
    throw new ApiError(message, response.status, data);
  }
  return data;
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  return value == null ? [] : [value];
}

export const api = {
  getRandomList(count = 6, lang = "cn", signal) {
    return get("get_random_list", { count, lang }, signal).then(asArray);
  },

  getListByUid(uid, lang = "cn", signal) {
    return get("get_list_by_uid", { uid, lang }, signal).then((value) =>
      Array.isArray(value) ? value[0] ?? null : value
    );
  },

  getListByUidList(uidList, lang = "cn", signal) {
    if (!Array.isArray(uidList) || uidList.length === 0) return Promise.resolve([]);
    return send("get_list_by_uid_list", "POST", { uid_list: uidList, lang }, "", signal).then(asArray);
  },

  getNeighborsByUid(uid, signal) {
    return get("get_neighbors_by_uid", { uid }, signal).then(asArray);
  },

  getSpellByUidList(uidList, lang = "cn", signal) {
    if (!Array.isArray(uidList) || uidList.length === 0) return Promise.resolve("");
    return send("get_spell_by_uid_list", "POST", { uid_list: uidList, lang }, "", signal).then((value) =>
      typeof value === "string" ? value : String(value ?? "")
    );
  },


  getCollections(signal) {
    return get("collections", {}, signal).then(asArray);
  },

  getCollection(collectionId, signal) {
    return get(`collections/${encodeURIComponent(collectionId)}`, {}, signal);
  },

  createCollection(payload, token, signal) {
    return send("collections", "POST", payload, token, signal);
  },

  updateCollection(collectionId, payload, token, signal) {
    return send(`collections/${encodeURIComponent(collectionId)}`, "PUT", payload, token, signal);
  },

  deleteCollection(collectionId, token, signal) {
    return send(`collections/${encodeURIComponent(collectionId)}`, "DELETE", undefined, token, signal);
  },

  // get_cls returns either {en, cn} category arrays or a UID array.
  // The backend's query parameter names are cls_key_1 and cls_key_2.
  getCategories(clsKey1 = "root", clsKey2 = "root", signal) {
    return get("get_cls", { cls_key_1: clsKey1, cls_key_2: clsKey2 }, signal);
  },
};
