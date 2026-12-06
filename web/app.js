(function () {
  "use strict";

  var DEFAULTS = window.BOUNCER_CONFIG || {};
  var SETTINGS_KEY = "bouncer.settings.v1";
  var ROUTES = {
    "landing": "Overview",
    "dashboard": "Dashboard",
    "policies": "Policies",
    "create-policy": "Create policy",
    "simulator": "Simulator",
    "vault": "Protected vault",
    "activity": "Activity",
    "approvals": "Approvals",
    "settings": "Settings",
    "documentation": "Documentation"
  };

  var state = {
    settings: loadSettings(),
    wallet: {
      available: false,
      connected: false,
      address: "",
      network: null,
      coins: null,
      connecting: false,
      status: "Checking for Adena."
    },
    data: {
      bouncerStats: null,
      vaultStats: null,
      account: null,
      policies: null,
      requests: null,
      balance: null,
      pending: null,
      history: null
    },
    errors: {},
    loading: false,
    lastLoadedAt: null,
    preparedAction: null,
    editingPolicyId: ""
  };

  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }
  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj || {}, key); }

  function loadSettings() {
    var saved = {};
    try { saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || "{}"); } catch (error) { saved = {}; }
    return Object.assign({}, DEFAULTS, saved);
  }

  function saveSettings() {
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch (error) { /* Storage can be unavailable. */ }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function text(value, fallback) {
    if (value === null || value === undefined || value === "") return fallback || "Unavailable";
    if (Array.isArray(value)) return value.length ? value.join(", ") : "None";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  }

  function pick(obj, keys) {
    if (!obj || typeof obj !== "object") return undefined;
    for (var i = 0; i < keys.length; i += 1) {
      if (hasOwn(obj, keys[i]) && obj[keys[i]] !== null && obj[keys[i]] !== undefined && obj[keys[i]] !== "") {
        return obj[keys[i]];
      }
    }
    return undefined;
  }

  function arrayFrom(data, keys) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") return null;
    for (var i = 0; i < keys.length; i += 1) {
      if (Array.isArray(data[keys[i]])) return data[keys[i]];
    }
    return null;
  }

  function listValue(value) {
    if (Array.isArray(value)) return value.map(function (item) { return String(item).trim(); }).filter(Boolean);
    if (typeof value === "string") return value.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
    return [];
  }

  function isAddress(value) {
    return /^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(String(value || "").trim());
  }

  function isRealmPath(value) {
    return /^gno\.land\/r\/[A-Za-z0-9._~/-]+$/.test(String(value || "").trim()) && String(value).indexOf("..") === -1;
  }

  function parseGnotToUgnot(value, options) {
    var opts = options || {};
    var raw = String(value == null ? "" : value).trim();
    if (!/^\d+(\.\d{1,6})?$/.test(raw)) {
      throw new Error("Enter an amount in GNOT with no more than 6 decimal places.");
    }
    var parts = raw.split(".");
    var whole = BigInt(parts[0]);
    var fraction = BigInt((parts[1] || "").padEnd(6, "0"));
    var ugnot = whole * 1000000n + fraction;
    if (!opts.allowZero && ugnot <= 0n) throw new Error("Amount must be greater than zero.");
    if (ugnot > 9223372036854775807n) throw new Error("Amount exceeds the realm int64 range.");
    return ugnot.toString();
  }

  function formatUgnot(value) {
    if (value === null || value === undefined || value === "") return "Unavailable";
    var raw = String(value).trim().replace(/ugnot$/i, "");
    if (!/^-?\d+$/.test(raw)) return text(value);
    var negative = raw.charAt(0) === "-";
    var digits = (negative ? raw.slice(1) : raw).padStart(7, "0");
    var whole = digits.slice(0, -6).replace(/^0+(?=\d)/, "");
    var fraction = digits.slice(-6).replace(/0+$/, "");
    return (negative ? "-" : "") + whole + (fraction ? "." + fraction : "") + " GNOT";
  }

  function ugnotToGnotInput(value) {
    if (value === null || value === undefined || value === "") return "";
    var raw = String(value).trim().replace(/ugnot$/i, "");
    if (!/^\d+$/.test(raw)) return "";
    var digits = raw.padStart(7, "0");
    var whole = digits.slice(0, -6).replace(/^0+(?=\d)/, "");
    var fraction = digits.slice(-6).replace(/0+$/, "");
    return whole + (fraction ? "." + fraction : "");
  }

  function parseNonNegativeInt(value, label) {
    var raw = String(value == null ? "" : value).trim();
    if (!/^\d+$/.test(raw)) throw new Error(label + " must be a whole number at or above zero.");
    var parsed = BigInt(raw);
    if (parsed > 9223372036854775807n) throw new Error(label + " exceeds the realm int64 range.");
    return parsed.toString();
  }

  function validateCsvAddresses(value, label) {
    var items = listValue(value);
    for (var i = 0; i < items.length; i += 1) {
      if (!isAddress(items[i])) throw new Error(label + " contains an invalid Gno address: " + items[i]);
    }
    return items.join(",");
  }

  function validateCsvRealmPaths(value, label) {
    var items = listValue(value);
    for (var i = 0; i < items.length; i += 1) {
      if (!isRealmPath(items[i])) throw new Error(label + " contains an invalid realm path: " + items[i]);
    }
    return items.join(",");
  }

  function validateRequestId(value) {
    var id = String(value || "").trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(id)) {
      throw new Error("Request ID must start with a letter or number and use only letters, numbers, dot, underscore, colon, or hyphen.");
    }
    return id;
  }

  function newRequestId(prefix) {
    var random = "";
    if (window.crypto && window.crypto.getRandomValues) {
      var bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      random = Array.prototype.map.call(bytes, function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
    } else {
      random = Math.random().toString(16).slice(2, 14);
    }
    return (prefix || "request") + "-" + Date.now().toString(36) + "-" + random;
  }

  function effectiveOwner() {
    return String(state.settings.ownerAddress || state.wallet.address || "").trim();
  }

  function trimSlash(value) { return String(value || "").replace(/\/+$/, ""); }

  function gnowebRealmUrl(path) {
    var cleanPath = String(path || "").replace(/^gno\.land\//, "");
    return trimSlash(state.settings.gnowebUrl) + "/" + cleanPath;
  }

  function updateMetaTags() {
    var values = {
      "gnoconnect:rpc": state.settings.rpcUrl,
      "gnoconnect:chainid": state.settings.chainId,
      "gnoconnect:txdomains": "auto," + hostFromUrl(state.settings.gnowebUrl)
    };
    Object.keys(values).forEach(function (name) {
      var meta = document.querySelector('meta[name="' + name + '"]');
      if (meta) meta.setAttribute("content", values[name]);
    });
  }

  function hostFromUrl(value) {
    try { return new URL(value).host; } catch (error) { return "onyx.testnets.gno.land"; }
  }

  function toast(message, kind) {
    var el = $("#toast");
    el.textContent = message;
    el.className = "toast" + (kind ? " " + kind : "");
    el.hidden = false;
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(function () { el.hidden = true; }, 5200);
  }

  function setNotice(message, kind) {
    var el = $("#global-notice");
    el.textContent = message;
    el.className = "notice" + (kind ? " " + kind : "");
  }

  function hexEncodeUtf8(value) {
    var bytes = new TextEncoder().encode(value);
    return Array.prototype.map.call(bytes, function (byte) {
      return byte.toString(16).padStart(2, "0");
    }).join("");
  }

  function base64DecodeUtf8(value) {
    var normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
    while (normalized.length % 4) normalized += "=";
    var binary = window.atob(normalized);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function extractAminoString(amino) {
    if (typeof amino === "string") return amino;
    if (Array.isArray(amino)) {
      for (var i = 0; i < amino.length; i += 1) {
        var found = extractAminoString(amino[i]);
        if (typeof found === "string") return found;
      }
      return null;
    }
    if (!amino || typeof amino !== "object") return null;
    if (Array.isArray(amino.results) && amino.results.length) {
      var first = amino.results[0];
      if (first && first.V && typeof first.V.value === "string") return first.V.value;
      return extractAminoString(first);
    }
    if (amino.V && typeof amino.V === "object" && typeof amino.V.value === "string") return amino.V.value;
    if (typeof amino.value === "string") return amino.value;
    if (typeof amino.Value === "string") return amino.Value;
    if (typeof amino.string === "string") return amino.string;
    if (amino.V) return extractAminoString(amino.V);
    if (amino.value && typeof amino.value === "object") return extractAminoString(amino.value);
    return null;
  }

  function gnoString(value) { return JSON.stringify(String(value)); }

  function qevalJson(expression) {
    var rpc = trimSlash(state.settings.rpcUrl);
    if (!/^https?:\/\//i.test(rpc)) return Promise.reject(new Error("RPC URL must start with http:// or https://."));
    var url = rpc + "/abci_query?path=" + encodeURIComponent('"vm/qeval_json"') + "&data=0x" + hexEncodeUtf8(expression);
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? window.setTimeout(function () { controller.abort(); }, 12000) : null;

    return fetch(url, controller ? { signal: controller.signal } : {})
      .then(function (response) {
        if (timer) window.clearTimeout(timer);
        if (!response.ok) throw new Error("RPC HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        if (payload && payload.error) {
          throw new Error(payload.error.message || payload.error.data || "RPC returned an error.");
        }
        var response = payload && payload.result && payload.result.response;
        if (!response) throw new Error("RPC response did not contain an ABCI response.");
        var base = response.ResponseBase || response;
        var log = base.Log || base.log || "";
        var errorValue = base.Error || base.error;
        if (errorValue) throw new Error(typeof errorValue === "string" ? errorValue : (log || "Realm query failed."));
        if (!base.Data && !base.data) throw new Error(log || "Realm query returned no data. The realm may not be deployed at the configured path.");
        var decoded = base64DecodeUtf8(base.Data || base.data);
        var amino;
        try { amino = JSON.parse(decoded); } catch (error) {
          throw new Error("Could not parse Amino JSON from RPC response.");
        }
        var realmJson = extractAminoString(amino);
        if (typeof realmJson !== "string") throw new Error("Amino JSON did not contain a string result.");
        try { return JSON.parse(realmJson); } catch (error) {
          return realmJson;
        }
      })
      .catch(function (error) {
        if (timer) window.clearTimeout(timer);
        if (error && error.name === "AbortError") throw new Error("RPC query timed out after 12 seconds.");
        throw error;
      });
  }

  function readRealm(path, fn, args) {
    var expression = path + "." + fn + "(" + (args || []).join(", ") + ")";
    return qevalJson(expression);
  }

  function adena() { return window.adena || null; }

  function walletResponseData(response) {
    if (!response || typeof response !== "object") return response;
    if (hasOwn(response, "data")) return response.data;
    if (hasOwn(response, "result")) return response.result;
    return response;
  }

  function walletResponseType(response) {
    return response && typeof response === "object" ? String(response.type || "") : "";
  }

  function assertWalletSuccess(response, action, allowedTypes) {
    if (!response || typeof response !== "object") return response;
    var type = walletResponseType(response);
    if (allowedTypes && allowedTypes.indexOf(type) !== -1) return response;
    var status = String(response.status || "").toLowerCase();
    var code = response.code;
    if (status === "failure" || (typeof code === "number" && code !== 0)) {
      var message = response.message || response.error || response.data && response.data.message || action + " was rejected or failed in Adena.";
      var walletDetail = response.data && (response.data.error || response.data.message);
      if (walletDetail && String(walletDetail) !== String(message)) message += " Detail: " + String(walletDetail);
      var detail = type ? " (" + type + (typeof code === "number" ? " " + code : "") + ")" : "";
      throw new Error(String(message) + detail);
    }
    return response;
  }

  function addAdenaNetwork(provider) {
    if (typeof provider.AddNetwork !== "function") {
      throw new Error("Adena does not know " + state.settings.chainId + " and cannot add it from this page. Add the Onyx network in Adena settings, then connect again.");
    }
    state.wallet.status = "Waiting for Adena approval to add the Onyx network.";
    renderWallet();
    return Promise.resolve()
      .then(function () {
        return provider.AddNetwork({
          chainId: state.settings.chainId,
          chainName: state.settings.networkName || "Onyx",
          rpcUrl: state.settings.rpcUrl
        });
      })
      .then(function (response) {
        return assertWalletSuccess(response, "Add Onyx network", ["NETWORK_ALREADY_EXISTS"]);
      });
  }

  function establishAdena(provider) {
    return Promise.resolve()
      .then(function () { return provider.AddEstablish("BOUNCER"); })
      .then(function (response) {
        return assertWalletSuccess(response, "Adena connection", ["ALREADY_CONNECTED"]);
      });
  }

  function switchAdenaNetwork(provider, networkAdded) {
    if (typeof provider.SwitchNetwork !== "function") {
      throw new Error("Adena is not on " + state.settings.chainId + ". Switch Adena to Onyx, then connect again.");
    }
    return Promise.resolve()
      .then(function () { return provider.SwitchNetwork(state.settings.chainId); })
      .then(function (response) {
        if (!networkAdded && walletResponseType(response) === "UNADDED_NETWORK") {
          return addAdenaNetwork(provider).then(function () { return switchAdenaNetwork(provider, true); });
        }
        return assertWalletSuccess(response, "Switch to Onyx", ["REDUNDANT_CHANGE_REQUEST"]);
      });
  }

  function readAdenaAccount(provider) {
    var account;
    return Promise.resolve()
      .then(function () { return provider.GetAccount(); })
      .then(function (response) {
        assertWalletSuccess(response, "GetAccount");
        account = walletResponseData(response) || {};
        if (typeof provider.GetNetwork !== "function") return null;
        return Promise.resolve()
          .then(function () { return provider.GetNetwork(); })
          .then(function (networkResponse) {
            assertWalletSuccess(networkResponse, "GetNetwork");
            return walletResponseData(networkResponse) || null;
          })
          .catch(function () { return null; });
      })
      .then(function (network) {
        return {
          account: account,
          network: network,
          chainId: pick(network, ["chainId", "chainID", "id"]) || pick(account, ["chainId", "chainID"])
        };
      });
  }

  function formatCoins(coins) {
    if (coins === null || coins === undefined || coins === "") return "Unavailable";
    if (typeof coins === "string") return coins;
    if (Array.isArray(coins)) {
      if (!coins.length) return "No coins returned";
      return coins.map(function (coin) {
        if (typeof coin === "string") return coin;
        var amount = pick(coin, ["amount", "value", "balance"]);
        var denom = pick(coin, ["denom", "denomination", "symbol"]);
        if (denom === "ugnot" && amount !== undefined) return formatUgnot(amount);
        return text(amount, "") + (denom ? " " + denom : "");
      }).join(", ");
    }
    if (typeof coins === "object") {
      var amount = pick(coins, ["amount", "value", "balance", "ugnot"]);
      var denom = pick(coins, ["denom", "denomination", "symbol"]);
      if (amount !== undefined) return denom === "ugnot" || !denom ? formatUgnot(amount) : String(amount) + " " + denom;
      return JSON.stringify(coins);
    }
    return String(coins);
  }

  function renderWallet() {
    var dot = $("#wallet-dot");
    dot.className = "status-dot" + (state.wallet.connected ? " ok" : state.wallet.available ? " warn" : " bad");
    $("#wallet-status").textContent = state.wallet.status;
    $("#wallet-address").textContent = state.wallet.address || "Not connected";
    var network = state.wallet.network;
    $("#wallet-network").textContent = network
      ? text(pick(network, ["networkName", "chainName", "name", "chainId", "chainID", "id"]), "Connected network")
      : "Unknown";
    $("#wallet-coins").textContent = formatCoins(state.wallet.coins);
    var connectButton = $("#connect-wallet");
    connectButton.disabled = !!state.wallet.connecting;
    connectButton.textContent = state.wallet.connecting ? "Waiting for Adena approval" : state.wallet.connected ? "Refresh Adena account" : "Connect Adena";
  }

  function detectWallet() {
    state.wallet.available = !!adena();
    if (!state.wallet.connected && !state.wallet.connecting && /^(Checking for Adena|Adena detected|Adena was not detected)/.test(state.wallet.status)) {
      state.wallet.status = state.wallet.available
        ? "Adena detected. Connect to sign transactions."
        : "Adena was not detected. Use gnoweb actions or gnokey commands as fallback.";
    }
    renderWallet();
  }

  function connectWallet() {
    if (state.wallet.connecting) return Promise.resolve(false);
    var provider = adena();
    if (!provider) {
      state.wallet.available = false;
      state.wallet.connected = false;
      state.wallet.status = "Adena is unavailable in this browser. Install or enable Adena, or use the gnoweb and gnokey fallback on each transaction review.";
      renderWallet();
      toast("Adena was not detected. No wallet connection was faked.", "bad");
      return Promise.resolve(false);
    }

    state.wallet.available = true;
    state.wallet.connecting = true;
    state.wallet.status = "Waiting for Adena approval. Approve the Adena popup, do not tap Connect again.";
    renderWallet();

    var stage = "connection request";
    return establishAdena(provider)
      .then(function () {
        stage = "account read";
        state.wallet.status = "Connected. Reading Adena account.";
        renderWallet();
        return readAdenaAccount(provider);
      })
      .then(function (result) {
        if (!result.chainId || String(result.chainId) === String(state.settings.chainId)) return result;
        stage = "network switch";
        state.wallet.status = "Adena is on " + result.chainId + ". Waiting for approval to switch to Onyx.";
        renderWallet();
        return switchAdenaNetwork(provider, false).then(function () {
          stage = "account read after network switch";
          return readAdenaAccount(provider);
        });
      })
      .then(function (result) {
        var account = result.account;
        var network = result.network;
        if (result.chainId && String(result.chainId) !== String(state.settings.chainId)) {
          throw new Error("Adena is on " + result.chainId + ", not " + state.settings.chainId + ". Switch Adena to Onyx, then connect again.");
        }
        var address = pick(account, ["address", "addr", "accountAddress"]);
        if (!address && account.account) address = pick(account.account, ["address", "addr"]);
        if (!address) throw new Error("Adena connected but did not return an account address.");
        state.wallet.connected = true;
        state.wallet.address = String(address);
        state.wallet.network = network;
        state.wallet.coins = pick(account, ["coins", "balance", "balances", "amount"]);
        if (state.wallet.coins === undefined && account.account) {
          state.wallet.coins = pick(account.account, ["coins", "balance", "balances", "amount"]);
        }
        state.wallet.connecting = false;
        state.wallet.status = "Connected through Adena.";
        state.settings.ownerAddress = state.wallet.address;
        saveSettings();
        fillSettingsForm();
        syncOwnerInputs();
        renderWallet();
        toast("Adena connected.", "ok");
        return refreshData().then(function () { return true; });
      })
      .catch(function (error) {
        state.wallet.connecting = false;
        state.wallet.connected = false;
        state.wallet.status = "Adena connection failed at " + stage + ": " + error.message + " You can still use gnoweb actions or gnokey commands.";
        renderWallet();
        toast(state.wallet.status, "bad");
        return false;
      });
  }

  function emptyState(title, message) {
    return '<div class="empty-state"><strong>' + escapeHtml(title) + '</strong><span>' + escapeHtml(message) + '</span></div>';
  }

  function detailRows(rows) {
    return rows.map(function (row) {
      return '<div class="detail-row"><dt>' + escapeHtml(row[0]) + '</dt><dd>' + escapeHtml(text(row[1])) + '</dd></div>';
    }).join("");
  }

  function rawDetails(data) {
    if (data === null || data === undefined) return "";
    return '<details class="raw-data"><summary>Raw realm JSON</summary><pre>' + escapeHtml(JSON.stringify(data, null, 2)) + '</pre></details>';
  }

  function decisionClass(decision) {
    var normalized = String(decision || "neutral").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
    return "decision decision-" + (normalized || "neutral");
  }

  function decisionBadge(decision) {
    return '<span class="' + decisionClass(decision) + '">' + escapeHtml(text(decision, "Unknown")) + '</span>';
  }

  function statCard(label, value, note) {
    return '<article class="stat-card"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(text(value)) + '</strong><small>' + escapeHtml(note || "") + '</small></article>';
  }

  function firstNumber(data, keys) {
    var value = pick(data, keys);
    return value === undefined ? "Unavailable" : value;
  }

  function policyId(policy) { return pick(policy, ["id", "policyId", "policyID", "policy_id"]); }
  function requestIdOf(request) { return pick(request, ["requestId", "requestID", "id", "request_id"]); }
  function requestStatus(request) { return pick(request, ["status", "decision", "state", "result"]); }
  function requestTarget(request) { return pick(request, ["targetPath", "targetRealm", "target", "realmPath"]); }
  function requestAmount(request) { return pick(request, ["amountUgnot", "amount", "amount_ugnot"]); }

  function renderDashboard() {
    var stats = state.data.bouncerStats;
    var account = state.data.account;
    var owner = effectiveOwner();
    var policies = arrayFrom(state.data.policies, ["policies", "items", "data", "results"]);
    var requests = arrayFrom(state.data.requests, ["requests", "items", "data", "results", "activity"]);
    var activePolicies = pick(stats, ["activePolicies", "activePolicyCount", "active"]);
    if (activePolicies === undefined && policies) {
      activePolicies = policies.filter(function (policy) {
        var active = pick(policy, ["active", "isActive", "enabled"]);
        return active === true || String(active).toLowerCase() === "true";
      }).length;
    }
    var totalPolicies = pick(stats, ["totalPolicies", "policyCount", "policies", "total"]);
    if (totalPolicies === undefined && policies) totalPolicies = policies.length;

    $("#dashboard-stats").innerHTML = [
      statCard("Total policies", totalPolicies === undefined ? "Unavailable" : totalPolicies, owner ? "Global realm stats or owner policy list" : "Global realm stats"),
      statCard("Active policies", activePolicies === undefined ? "Unavailable" : activePolicies, "From realm data only"),
      statCard("Approved requests", firstNumber(stats, ["approvedRequests", "approved", "allowedRequests", "allowed", "executions"]), "BOUNCER StatsJSON"),
      statCard("Blocked requests", firstNumber(stats, ["blockedRequests", "blocked", "blocks"]), "BOUNCER StatsJSON")
    ].join("");

    var paused = pick(account, ["emergencyPaused", "paused", "isEmergencyPaused", "emergencyPause"]);
    var protection = $("#protection-status");
    if (!owner) {
      protection.textContent = "Set a read owner or connect Adena";
      protection.className = "protection-status";
    } else if (paused === true || String(paused).toLowerCase() === "true") {
      protection.textContent = "Emergency pause active";
      protection.className = "protection-status bad";
    } else if (paused === false || String(paused).toLowerCase() === "false") {
      protection.textContent = "Protection active";
      protection.className = "protection-status ok";
    } else {
      protection.textContent = "Protection status unavailable";
      protection.className = "protection-status";
    }

    $("#dashboard-account").innerHTML = owner
      ? detailRows([
          ["Read owner", owner],
          ["Emergency paused", paused === undefined ? "Unavailable" : paused],
          ["Policy count", pick(account, ["policyCount", "totalPolicies", "policies"])],
          ["Active policies", policies ? policies.filter(function (policy) { var a = pick(policy, ["active", "isActive", "enabled"]); return a === true || String(a).toLowerCase() === "true"; }).length : pick(account, ["activePolicyCount", "activePolicies"])],
          ["Account error", state.errors.account || "None"]
        ]) + rawDetails(account)
      : emptyState("No read owner selected", "Connect Adena or set a read owner address in Settings. Account data will not be invented.");

    var balance = state.data.balance;
    var vaultStats = state.data.vaultStats;
    $("#dashboard-vault").innerHTML = detailRows([
      ["Available balance", balance ? formatUgnot(pick(balance, ["availableUgnot", "available", "balanceUgnot", "balance"])) : "Unavailable"],
      ["Locked balance", balance ? formatUgnot(pick(balance, ["lockedUgnot", "locked", "pendingUgnot", "pending"])) : "Unavailable"],
      ["Vault total deposits", vaultStats ? formatUgnot(pick(vaultStats, ["depositedUgnot", "totalDepositsUgnot", "totalDepositedUgnot", "depositsUgnot"])) : "Unavailable"],
      ["Vault transfers", firstNumber(vaultStats, ["totalTransfers", "transfers", "executedTransfers"])],
      ["Vault error", state.errors.balance || state.errors.vaultStats || "None"]
    ]) + rawDetails(balance || vaultStats);

    $("#dashboard-recent").innerHTML = renderRequestList(requests, {
      limit: 5,
      emptyTitle: owner ? "No recent authorization activity" : "No owner selected",
      emptyMessage: owner ? "The realm returned no requests for this owner, or the request read is unavailable." : "Connect Adena or set a read owner to load activity.",
      error: state.errors.requests
    });
  }

  function renderVaultStats() {
    var balance = state.data.balance;
    var pending = arrayFrom(state.data.pending, ["pending", "transfers", "items", "data", "results"]);
    var stats = state.data.vaultStats;
    $("#vault-stats").innerHTML = [
      statCard("Available", balance ? formatUgnot(pick(balance, ["availableUgnot", "available", "balanceUgnot", "balance"])) : "Unavailable", effectiveOwner() ? "Vault BalanceJSON" : "Set a read owner"),
      statCard("Locked pending", balance ? formatUgnot(pick(balance, ["lockedUgnot", "locked", "pendingUgnot", "pending"])) : "Unavailable", "Vault BalanceJSON"),
      statCard("Pending transfers", pending ? pending.length : "Unavailable", stats ? "Vault PendingJSON" : "Vault data unavailable")
    ].join("");
  }

  function renderPolicies() {
    var owner = effectiveOwner();
    var policies = arrayFrom(state.data.policies, ["policies", "items", "data", "results"]);
    var paused = pick(state.data.account, ["emergencyPaused", "paused", "isEmergencyPaused", "emergencyPause"]);
    $("#emergency-status").textContent = !owner
      ? "Set a read owner or connect Adena to load pause state. Signing uses the connected Adena account."
      : paused === undefined
        ? "Pause state unavailable from AccountJSON." + (state.errors.account ? " " + state.errors.account : "")
        : paused === true || String(paused).toLowerCase() === "true"
          ? "Emergency pause is active for " + owner + ". New authorization requests should block."
          : "Emergency pause is inactive for " + owner + ".";

    if (!owner) {
      $("#policies-list").innerHTML = emptyState("No read owner selected", "Connect Adena or set a read owner address in Settings to load policies.");
      return;
    }
    if (!policies) {
      $("#policies-list").innerHTML = emptyState("Policies unavailable", state.errors.policies || "The BOUNCER realm did not return a policy list.");
      return;
    }
    if (!policies.length) {
      $("#policies-list").innerHTML = emptyState("No policies found", "The realm returned an empty policy list for " + owner + ". Create a policy before expecting protected actions to pass.");
      return;
    }

    $("#policies-list").innerHTML = policies.map(function (policy, index) {
      var id = policyId(policy);
      var active = pick(policy, ["active", "isActive", "enabled"]);
      var isActive = active === true || String(active).toLowerCase() === "true";
      var approved = listValue(pick(policy, ["approvedRecipients", "approvedRecipientsCSV", "allowlist", "approved"]));
      var blocked = listValue(pick(policy, ["blockedRecipients", "blockedRecipientsCSV", "blocklist", "blocked"]));
      var trusted = listValue(pick(policy, ["trustedTargets", "trustedTargetPaths", "trustedTargetsCSV", "trustedRealms"]));
      var approvers = listValue(pick(policy, ["approvers", "approversCSV", "approvalAddresses"]));
      var emergencyPaused = pick(policy, ["emergencyPaused", "policyEmergencyPaused", "paused", "isEmergencyPaused"]);
      var isEmergencyPaused = emergencyPaused === true || String(emergencyPaused).toLowerCase() === "true";
      return '<article class="policy-card">' +
        '<div class="policy-card-head"><div><h3>' + escapeHtml(text(pick(policy, ["name", "title"]), "Unnamed policy")) + '</h3>' +
        '<p>' + escapeHtml(text(pick(policy, ["description", "desc"]), "No description returned.")) + '</p></div>' +
        '<span class="badge ' + (isActive ? "badge-outline" : "badge-muted") + '">' + (active === undefined ? "Status unknown" : isActive ? "Active" : "Inactive") + '</span></div>' +
        '<div class="meta-grid">' +
          metaItem("Policy ID", id) +
          metaItem("Owner", pick(policy, ["owner", "ownerAddress"])) +
          metaItem("Target", pick(policy, ["targetPath", "targetRealm", "target"])) +
          metaItem("Action", pick(policy, ["actionType", "action"])) +
          metaItem("Max per action", formatUgnot(pick(policy, ["maxAmountUgnot", "maxAmount", "maxTransferUgnot"]))) +
          metaItem("Window limit", formatUgnot(pick(policy, ["windowLimitUgnot", "spendingLimitUgnot", "windowLimit"]))) +
          metaItem("Window seconds", pick(policy, ["windowSeconds", "windowDurationSeconds"])) +
          metaItem("Max actions", pick(policy, ["maxActions", "maxActionsPerWindow"])) +
          metaItem("Approval threshold", formatUgnot(pick(policy, ["approvalThresholdUgnot", "approvalThreshold"]))) +
          metaItem("Required approvals", pick(policy, ["requiredApprovals", "requiredApprovalCount"])) +
          metaItem("Created height", pick(policy, ["createdHeight", "creationHeight", "createdAtHeight"])) +
          metaItem("Updated height", pick(policy, ["updatedHeight", "updatedAtHeight"])) +
          metaItem("Emergency paused", emergencyPaused === undefined ? "Unavailable" : emergencyPaused) +
        '</div>' +
        detailRows([
          ["Approved recipients", approved.length ? approved.join(", ") : "None returned"],
          ["Blocked recipients", blocked.length ? blocked.join(", ") : "None returned"],
          ["Trusted targets", trusted.length ? trusted.join(", ") : "None returned"],
          ["Approvers", approvers.length ? approvers.join(", ") : "None returned"]
        ]) +
        '<div class="card-actions">' +
          '<button class="button button-secondary" type="button" data-policy-edit="' + index + '">Edit</button>' +
          '<button class="button button-secondary" type="button" data-policy-toggle="' + index + '">' + (isActive ? "Deactivate" : "Activate") + '</button>' +
          '<button class="button ' + (isEmergencyPaused ? "button-secondary" : "button-danger") + '" type="button" data-policy-pause="' + index + '">' + (isEmergencyPaused ? "Resume policy" : "Emergency pause policy") + '</button>' +
          '<button class="button button-danger" type="button" data-policy-delete="' + index + '">Delete</button>' +
        '</div>' + rawDetails(policy) + '</article>';
    }).join("");
  }

  function metaItem(label, value) {
    return '<div><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(text(value)) + '</strong></div>';
  }

  function renderRequestCard(request, options) {
    var opts = options || {};
    var id = requestIdOf(request);
    var status = requestStatus(request);
    var owner = pick(request, ["owner", "ownerAddress", "initiator", "caller"]);
    var target = requestTarget(request);
    var recipient = pick(request, ["recipient", "recipientAddress", "to"]);
    var amount = requestAmount(request);
    var reason = pick(request, ["reason", "explanation", "message", "error"]);
    var passed = listValue(pick(request, ["passedPolicies", "passed", "passedPolicyIds"]));
    var failed = listValue(pick(request, ["failedPolicies", "failed", "failedPolicyIds", "violations"]));
    var approvals = pick(request, ["approvalsReceived", "receivedApprovals", "approvalCount", "approvals"]);
    var required = pick(request, ["requiredApprovals", "requiredApprovalCount"]);
    var height = pick(request, ["blockHeight", "createdHeight", "height"]);
    var time = pick(request, ["createdAt", "timestamp", "time", "updatedAt"]);
    var hash = pick(request, ["txHash", "transactionHash", "hash"]);

    var actions = "";
    if (opts.approvalActions && id) {
      actions = '<div class="card-actions">' +
        '<button class="button button-primary" type="button" data-approve-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner || effectiveOwner()) + '" data-request-target="' + escapeHtml(target || state.settings.vaultPath) + '">Review approval</button>' +
        '<button class="button button-danger" type="button" data-reject-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner || effectiveOwner()) + '" data-request-target="' + escapeHtml(target || state.settings.vaultPath) + '">Review rejection</button>' +
        '<button class="button button-secondary" type="button" data-execute-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner || effectiveOwner()) + '">Review execute approved</button>' +
        '<button class="button button-secondary" type="button" data-sync-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner || effectiveOwner()) + '">Review sync pending</button>' +
        '<button class="button button-secondary" type="button" data-cancel-request="' + escapeHtml(id) + '">Review cancel pending</button>' +
      '</div>';
    }

    return '<article class="request-card">' +
      '<div class="request-card-head"><div><h3>' + escapeHtml(text(id, "Request ID unavailable")) + '</h3>' +
      '<p>' + escapeHtml(text(pick(request, ["actionType", "action"]), "Action unavailable")) + ' · ' + escapeHtml(formatUgnot(amount)) + '</p></div>' +
      decisionBadge(status) + '</div>' +
      '<div class="meta-grid">' +
        metaItem("Owner", owner) +
        metaItem("Target realm", target) +
        metaItem("Recipient", recipient) +
        metaItem("Approvals", approvals === undefined && required === undefined ? "Unavailable" : text(approvals, "0") + " of " + text(required, "Unavailable")) +
        metaItem("Block height", height) +
        metaItem("Time", time) +
        metaItem("Expires", pick(request, ["expiresAt", "expiry", "expiresAtHeight", "expiryHeight"])) +
        metaItem("Transaction hash", hash || "Not provided by realm") +
        metaItem("Decision", status) +
      '</div>' +
      detailRows([
        ["Reason", reason || "No explanation returned"],
        ["Passed policies", passed.length ? passed.join(", ") : "None returned"],
        ["Failed policies", failed.length ? failed.join(", ") : "None returned"]
      ]) + actions + rawDetails(request) + '</article>';
  }

  function renderRequestList(requests, options) {
    var opts = options || {};
    if (!requests) {
      return emptyState(opts.emptyTitle || "Requests unavailable", opts.error || opts.emptyMessage || "The realm did not return request data.");
    }
    var filtered = requests.slice();
    if (opts.filter) {
      filtered = filtered.filter(function (request) {
        return String(requestStatus(request) || "").toUpperCase().indexOf(opts.filter.toUpperCase()) !== -1;
      });
    }
    if (opts.limit) filtered = filtered.slice(0, opts.limit);
    if (!filtered.length) {
      return emptyState(opts.emptyTitle || "No requests found", opts.emptyMessage || "The realm returned no matching requests.");
    }
    return '<div class="card-list">' + filtered.map(function (request) {
      return renderRequestCard(request, opts);
    }).join("") + '</div>';
  }

  function renderHistoryList(history, error) {
    if (!history) return emptyState("Vault history unavailable", error || "The vault realm did not return history.");
    if (!history.length) return emptyState("No vault history", "The vault returned an empty history list for the read owner.");
    return '<div class="card-list">' + history.map(function (entry) {
      var normalized = Object.assign({}, entry);
      if (!requestIdOf(normalized)) normalized.requestId = pick(entry, ["id", "transferId", "historyId"]) || "Vault record";
      if (!requestStatus(normalized)) normalized.status = pick(entry, ["kind", "type", "event"]) || "Recorded";
      return renderRequestCard(normalized, {});
    }).join("") + '</div>';
  }

  function renderPendingList(pending, error) {
    if (!pending) return emptyState("Pending transfers unavailable", error || "The vault realm did not return pending transfers.");
    if (!pending.length) return emptyState("No pending vault transfers", "The vault returned an empty pending list for the read owner.");
    return '<div class="card-list">' + pending.map(function (entry) {
      var id = requestIdOf(entry);
      var normalized = Object.assign({}, entry);
      if (!requestStatus(normalized)) normalized.status = "PENDING_APPROVAL";
      var card = renderRequestCard(normalized, {});
      if (!id) return card;
      var owner = pick(entry, ["owner", "ownerAddress", "initiator", "caller"]) || effectiveOwner();
      return card.replace('</article>', '<div class="card-actions">' +
        '<button class="button button-primary" type="button" data-execute-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner) + '">Review execute approved</button>' +
        '<button class="button button-secondary" type="button" data-sync-request="' + escapeHtml(id) + '" data-request-owner="' + escapeHtml(owner) + '">Review sync pending</button>' +
        '<button class="button button-secondary" type="button" data-cancel-request="' + escapeHtml(id) + '">Review cancel pending</button>' +
      '</div></article>');
    }).join("") + '</div>';
  }

  function renderActivity() {
    var owner = effectiveOwner();
    var requests = arrayFrom(state.data.requests, ["requests", "items", "data", "results", "activity"]);
    var history = arrayFrom(state.data.history, ["history", "items", "data", "results", "transfers"]);
    var filter = $("#activity-filter").value;
    $("#activity-requests").innerHTML = renderRequestList(requests, {
      filter: filter,
      emptyTitle: owner ? "No authorization activity" : "No owner selected",
      emptyMessage: owner ? "No matching BOUNCER requests were returned for this owner." : "Connect Adena or set a read owner to load authorization activity.",
      error: state.errors.requests
    });
    $("#activity-vault").innerHTML = owner
      ? renderHistoryList(history, state.errors.history)
      : emptyState("No owner selected", "Connect Adena or set a read owner to load vault history.");
  }

  function renderApprovals() {
    var owner = effectiveOwner();
    var requests = arrayFrom(state.data.requests, ["requests", "items", "data", "results", "activity"]);
    if (!owner) {
      $("#approvals-list").innerHTML = emptyState("No owner selected", "Connect Adena or set a read owner to load pending requests. You can still prepare an approval by request ID below.");
      return;
    }
    if (!requests) {
      $("#approvals-list").innerHTML = emptyState("Approvals unavailable", state.errors.requests || "The BOUNCER realm did not return requests.");
      return;
    }
    var relevant = requests.filter(function (request) {
      var status = String(requestStatus(request) || "").toUpperCase();
      return status.indexOf("PENDING") !== -1 || status === "APPROVED" || status.indexOf("REQUIRE") !== -1;
    });
    $("#approvals-list").innerHTML = renderRequestList(relevant, {
      approvalActions: true,
      emptyTitle: "No pending or approved requests",
      emptyMessage: "The realm returned no pending or approved requests for " + owner + "."
    });
  }

  function renderVaultLists() {
    var owner = effectiveOwner();
    var pending = arrayFrom(state.data.pending, ["pending", "transfers", "items", "data", "results"]);
    var history = arrayFrom(state.data.history, ["history", "items", "data", "results", "transfers"]);
    $("#vault-pending").innerHTML = owner
      ? renderPendingList(pending, state.errors.pending)
      : emptyState("No owner selected", "Connect Adena or set a read owner to load pending vault transfers.");
    $("#vault-history").innerHTML = owner
      ? renderHistoryList(history, state.errors.history)
      : emptyState("No owner selected", "Connect Adena or set a read owner to load vault history.");
  }

  function renderConnectionDetails() {
    $("#connection-details").innerHTML = detailRows([
      ["Network", state.settings.networkName],
      ["Chain ID", state.settings.chainId],
      ["RPC", state.settings.rpcUrl],
      ["Gnoweb", state.settings.gnowebUrl],
      ["BOUNCER realm", state.settings.bouncerPath],
      ["Vault realm", state.settings.vaultPath],
      ["Read owner", effectiveOwner() || "Not set"],
      ["Wallet", state.wallet.connected ? state.wallet.address : state.wallet.status],
      ["Last chain refresh", state.lastLoadedAt ? state.lastLoadedAt.toLocaleString() : "Not loaded"]
    ]);
    $("#network-label").textContent = state.settings.networkName + " · " + state.settings.chainId;
    $("#footer-network").textContent = state.settings.networkName + " · " + state.settings.chainId;
    $("#vault-gnoweb-link").href = gnowebRealmUrl(state.settings.vaultPath);
    $("#bouncer-gnoweb-link").href = gnowebRealmUrl(state.settings.bouncerPath);
    $("#docs-vault-gnoweb-link").href = gnowebRealmUrl(state.settings.vaultPath);
  }

  function renderAll() {
    renderWallet();
    renderDashboard();
    renderPolicies();
    renderVaultStats();
    renderVaultLists();
    renderActivity();
    renderApprovals();
    renderConnectionDetails();
  }

  function settle(key, promise) {
    return promise.then(function (value) {
      state.data[key] = value;
      delete state.errors[key];
      return { key: key, ok: true };
    }).catch(function (error) {
      state.data[key] = null;
      state.errors[key] = error.message || String(error);
      return { key: key, ok: false, error: state.errors[key] };
    });
  }

  function refreshData() {
    if (state.loading) return Promise.resolve();
    state.loading = true;
    $("#rpc-dot").className = "status-dot warn";
    setNotice("Loading live realm data from " + state.settings.rpcUrl + ".");
    var owner = effectiveOwner();
    var limit = parseInt(state.settings.requestLimit, 10);
    if (!Number.isFinite(limit) || limit < 1) limit = 50;
    if (limit > 200) limit = 200;

    var jobs = [
      settle("bouncerStats", readRealm(state.settings.bouncerPath, "StatsJSON", [])),
      settle("vaultStats", readRealm(state.settings.vaultPath, "StatsJSON", []))
    ];

    if (owner && isAddress(owner)) {
      jobs.push(settle("account", readRealm(state.settings.bouncerPath, "AccountJSON", [gnoString(owner)])));
      jobs.push(settle("policies", readRealm(state.settings.bouncerPath, "PoliciesJSON", [gnoString(owner)])));
      jobs.push(settle("requests", readRealm(state.settings.bouncerPath, "RequestsJSON", [gnoString(owner), String(limit)])));
      jobs.push(settle("balance", readRealm(state.settings.vaultPath, "BalanceJSON", [gnoString(owner)])));
      jobs.push(settle("pending", readRealm(state.settings.vaultPath, "PendingJSON", [gnoString(owner)])));
      jobs.push(settle("history", readRealm(state.settings.vaultPath, "HistoryJSON", [gnoString(owner), String(limit)])));
    } else {
      ["account", "policies", "requests", "balance", "pending", "history"].forEach(function (key) {
        state.data[key] = null;
        delete state.errors[key];
      });
      if (owner && !isAddress(owner)) {
        state.errors.account = "Read owner address is invalid.";
      }
    }

    return Promise.all(jobs).then(function (results) {
      state.loading = false;
      state.lastLoadedAt = new Date();
      var okCount = results.filter(function (result) { return result.ok; }).length;
      var failed = results.filter(function (result) { return !result.ok; });
      $("#rpc-dot").className = "status-dot " + (okCount === results.length ? "ok" : okCount ? "warn" : "bad");
      if (okCount === results.length) {
        setNotice("Live realm data loaded from " + state.settings.networkName + " at " + state.lastLoadedAt.toLocaleTimeString() + ".", "ok");
      } else if (okCount) {
        setNotice("Some realm reads loaded. Unavailable reads: " + failed.map(function (item) { return item.key; }).join(", ") + ". The realms may not be deployed yet or RPC may be unavailable.", "bad");
      } else {
        setNotice("Realm data unavailable. The configured realms may not be deployed on " + state.settings.networkName + ", or RPC is unreachable. No values were invented.", "bad");
      }
      renderAll();
    });
  }

  function renderEvaluation(container, result, context) {
    var decision = pick(result, ["decision", "result", "status", "outcome"]);
    var reason = pick(result, ["reason", "explanation", "message"]);
    var passed = listValue(pick(result, ["passedPolicies", "passed", "passedPolicyIds"]));
    var failed = listValue(pick(result, ["failedPolicies", "failed", "failedPolicyIds", "violations"]));
    var kind = "";
    var upper = String(decision || "").toUpperCase();
    if (upper.indexOf("ALLOW") !== -1) kind = " ok";
    if (upper.indexOf("BLOCK") !== -1) kind = " bad";
    if (upper.indexOf("APPROVAL") !== -1 || upper.indexOf("PENDING") !== -1) kind = " warn";
    container.className = "result-box" + (container.id === "simulator-result" ? " result-box-large" : "") + kind;
    container.innerHTML =
      '<div class="button-row">' + decisionBadge(decision || "Decision unavailable") +
      '<span class="badge badge-outline">Read-only simulation</span></div>' +
      '<p><strong>Reason:</strong> ' + escapeHtml(text(reason, "No reason returned by the realm.")) + '</p>' +
      detailRows([
        ["Owner", context.owner],
        ["Target realm", context.target],
        ["Action", context.action],
        ["Recipient", context.recipient],
        ["Amount", formatUgnot(context.amountUgnot)],
        ["Passed policies", passed.length ? passed.join(", ") : "None returned"],
        ["Failed policies", failed.length ? failed.join(", ") : "None returned"],
        ["Request ID", pick(result, ["requestId", "requestID", "id"]) || "Not created by simulation"]
      ]) + rawDetails(result);
  }

  function runEvaluation(form, container) {
    var data = new FormData(form);
    var owner = String(data.get("owner") || "").trim();
    var target = String(data.get("target") || "").trim();
    var recipient = String(data.get("recipient") || "").trim();
    var action = String(data.get("action") || "").trim();
    var amountUgnot;
    try {
      if (!isAddress(owner)) throw new Error("Enter a valid policy owner address.");
      if (!isRealmPath(target)) throw new Error("Enter a valid target realm path.");
      if (!isAddress(recipient)) throw new Error("Enter a valid recipient address.");
      if (!action) throw new Error("Enter an action type.");
      amountUgnot = parseGnotToUgnot(data.get("amount"));
    } catch (error) {
      container.className = "result-box" + (container.id === "simulator-result" ? " result-box-large" : "") + " bad";
      container.textContent = error.message;
      return Promise.resolve(false);
    }

    container.className = "result-box" + (container.id === "simulator-result" ? " result-box-large" : "");
    container.textContent = "Calling EvaluateJSON on the configured BOUNCER realm. This is read only.";
    return readRealm(state.settings.bouncerPath, "EvaluateJSON", [
      gnoString(owner),
      gnoString(target),
      gnoString(action),
      gnoString(recipient),
      amountUgnot
    ]).then(function (result) {
      renderEvaluation(container, result, {
        owner: owner,
        target: target,
        action: action,
        recipient: recipient,
        amountUgnot: amountUgnot
      });
      return true;
    }).catch(function (error) {
      container.className = "result-box" + (container.id === "simulator-result" ? " result-box-large" : "") + " bad";
      container.innerHTML = '<strong>Simulation unavailable.</strong><p>' + escapeHtml(error.message) + '</p><p>No decision was invented. Check that the BOUNCER realm is deployed at the configured path and that the owner has applicable policies.</p>';
      return false;
    });
  }

  function shellQuote(value) {
    return "'" + String(value).replace(/'/g, "'\\''") + "'";
  }

  function gnokeyCommand(action) {
    var parts = [
      "gnokey maketx call",
      "-pkgpath " + shellQuote(action.pkgPath),
      "-func " + shellQuote(action.func)
    ];
    action.args.forEach(function (arg) { parts.push("-args " + shellQuote(arg)); });
    if (action.sendUgnot && action.sendUgnot !== "0") parts.push("-send " + shellQuote(action.sendUgnot + "ugnot"));
    parts.push("-gas-fee " + shellQuote(String(state.settings.gasFee) + "ugnot"));
    parts.push("-gas-wanted " + shellQuote(String(state.settings.gasWanted)));
    parts.push("-broadcast");
    parts.push("-chainid " + shellQuote(state.settings.chainId));
    parts.push("-remote " + shellQuote(state.settings.rpcUrl));
    parts.push("YOUR_KEY_NAME");
    return parts.join(" \\\n  ");
  }

  function gnowebActionUrl(action) {
    var base = gnowebRealmUrl(action.pkgPath) + "$help&func=" + encodeURIComponent(action.func);
    action.args.forEach(function (arg, index) {
      base += "&arg" + (index + 1) + "=" + encodeURIComponent(arg);
    });
    return base;
  }

  function prepareAction(action) {
    state.preparedAction = action;
    $("#action-title").textContent = action.label;
    $("#action-summary").textContent = action.summary;
    $("#action-realm").textContent = action.pkgPath;
    $("#action-function").textContent = action.func;
    $("#action-send").textContent = action.sendUgnot && action.sendUgnot !== "0" ? formatUgnot(action.sendUgnot) : "No coins sent";
    $("#action-gas").textContent = state.settings.gasFee + " ugnot fee, " + state.settings.gasWanted + " gas wanted";
    $("#action-command").value = gnokeyCommand(action);
    $("#action-gnoweb").href = gnowebActionUrl(action);
    var result = $("#action-result");
    result.className = "result-box";
    if (!adena()) {
      result.textContent = "Adena was not detected. Use the gnoweb action link or copy the gnokey command. No transaction has been signed.";
    } else if (!state.wallet.connected) {
      result.textContent = "Adena is detected but not connected. Connect Adena to sign here, or use gnoweb or gnokey.";
    } else {
      result.textContent = "Ready to request Adena signature from " + state.wallet.address + ". Review every field before signing.";
    }
    $("#action-panel").hidden = false;
    $("#action-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function signPreparedAction() {
    var action = state.preparedAction;
    var result = $("#action-result");
    if (!action) {
      result.textContent = "No action is prepared.";
      return Promise.resolve(false);
    }
    var provider = adena();
    if (!provider || typeof provider.DoContract !== "function") {
      result.className = "result-box bad";
      result.textContent = "Adena DoContract is unavailable. Use the gnoweb action link or gnokey command. No transaction was signed.";
      return Promise.resolve(false);
    }
    if (!state.wallet.connected || !state.wallet.address) {
      result.className = "result-box warn";
      result.textContent = "Connect Adena first, then review this action again before signing.";
      return connectWallet();
    }

    var payload = {
      messages: [{
        type: "/vm.m_call",
        value: {
          caller: state.wallet.address,
          send: action.sendUgnot && action.sendUgnot !== "0" ? action.sendUgnot + "ugnot" : "",
          pkg_path: action.pkgPath,
          func: action.func,
          args: action.args.map(function (arg) { return String(arg); })
        }
      }],
      gasFee: Number(state.settings.gasFee),
      gasWanted: Number(state.settings.gasWanted),
      networkInfo: {
        chainId: state.settings.chainId,
        rpcUrl: state.settings.rpcUrl
      }
    };

    result.className = "result-box";
    result.textContent = "Waiting for Adena to review and sign the transaction.";
    return Promise.resolve()
      .then(function () { return provider.DoContract(payload); })
      .then(function (response) {
        assertWalletSuccess(response, action.label);
        var data = walletResponseData(response);
        var hash = pick(data, ["hash", "txHash", "transactionHash"]) || pick(response, ["hash", "txHash", "transactionHash"]);
        result.className = "result-box ok";
        result.innerHTML = '<strong>Adena returned a successful response.</strong>' +
          (hash ? '<p>Transaction hash: ' + escapeHtml(hash) + '</p>' : '<p>No transaction hash was returned by Adena.</p>') +
          rawDetails(response);
        toast(action.label + " submitted through Adena.", "ok");
        return refreshData().then(function () { return true; });
      })
      .catch(function (error) {
        result.className = "result-box bad";
        result.textContent = "Adena did not complete the transaction: " + error.message + " No success was assumed. You can retry or use gnoweb or gnokey.";
        toast("Adena transaction was not completed.", "bad");
        return false;
      });
  }

  function policyArgsFromForm(form, includeId) {
    var data = new FormData(form);
    var name = String(data.get("name") || "").trim();
    if (!name) throw new Error("Policy name is required.");
    var targetPath = String(data.get("targetPath") || "").trim();
    if (targetPath && !isRealmPath(targetPath)) throw new Error("Target realm path is invalid.");
    var args = [];
    if (includeId) {
      var id = String(data.get("policyId") || "").trim();
      if (!id) throw new Error("Policy ID is missing for edit mode.");
      args.push(id);
    }
    args.push(
      name,
      String(data.get("description") || "").trim(),
      targetPath,
      String(data.get("actionType") || "").trim(),
      parseGnotToUgnot(data.get("maxAmount"), { allowZero: true }),
      parseGnotToUgnot(data.get("windowLimit"), { allowZero: true }),
      parseNonNegativeInt(data.get("windowSeconds"), "Window seconds"),
      parseNonNegativeInt(data.get("maxActions"), "Maximum actions"),
      validateCsvAddresses(data.get("approvedRecipients"), "Approved recipients"),
      validateCsvAddresses(data.get("blockedRecipients"), "Blocked recipients"),
      validateCsvRealmPaths(data.get("trustedTargets"), "Trusted targets"),
      parseGnotToUgnot(data.get("approvalThreshold"), { allowZero: true }),
      parseNonNegativeInt(data.get("requiredApprovals"), "Required approvals"),
      validateCsvAddresses(data.get("approvers"), "Approvers")
    );
    return args;
  }

  function fillPolicyForm(policy) {
    var form = $("#policy-form");
    var id = policyId(policy);
    state.editingPolicyId = id ? String(id) : "";
    form.elements.policyId.value = state.editingPolicyId;
    form.elements.name.value = text(pick(policy, ["name", "title"]), "");
    form.elements.description.value = text(pick(policy, ["description", "desc"]), "");
    form.elements.targetPath.value = text(pick(policy, ["targetPath", "targetRealm", "target"]), "");
    form.elements.actionType.value = text(pick(policy, ["actionType", "action"]), "");
    form.elements.maxAmount.value = ugnotToGnotInput(pick(policy, ["maxAmountUgnot", "maxAmount", "maxTransferUgnot"]));
    form.elements.windowLimit.value = ugnotToGnotInput(pick(policy, ["windowLimitUgnot", "spendingLimitUgnot", "windowLimit"]));
    form.elements.windowSeconds.value = text(pick(policy, ["windowSeconds", "windowDurationSeconds"]), "");
    form.elements.maxActions.value = text(pick(policy, ["maxActions", "maxActionsPerWindow"]), "");
    form.elements.approvedRecipients.value = listValue(pick(policy, ["approvedRecipients", "approvedRecipientsCSV", "allowlist", "approved"])).join(", ");
    form.elements.blockedRecipients.value = listValue(pick(policy, ["blockedRecipients", "blockedRecipientsCSV", "blocklist", "blocked"])).join(", ");
    form.elements.trustedTargets.value = listValue(pick(policy, ["trustedTargets", "trustedTargetPaths", "trustedTargetsCSV", "trustedRealms"])).join(", ");
    form.elements.approvalThreshold.value = ugnotToGnotInput(pick(policy, ["approvalThresholdUgnot", "approvalThreshold"]));
    form.elements.requiredApprovals.value = text(pick(policy, ["requiredApprovals", "requiredApprovalCount"]), "");
    form.elements.approvers.value = listValue(pick(policy, ["approvers", "approversCSV", "approvalAddresses"])).join(", ");
    $("#policy-form-heading").textContent = "Edit policy";
    $("#policy-submit").textContent = "Review update policy transaction";
    window.location.hash = "#/create-policy";
  }

  function resetPolicyForm() {
    var form = $("#policy-form");
    form.reset();
    form.elements.policyId.value = "";
    form.elements.targetPath.value = state.settings.vaultPath;
    form.elements.trustedTargets.value = state.settings.vaultPath;
    state.editingPolicyId = "";
    $("#policy-form-heading").textContent = "Create policy";
    $("#policy-submit").textContent = "Review create policy transaction";
  }

  function fillSettingsForm() {
    var form = $("#settings-form");
    if (!form) return;
    ["networkName", "chainId", "rpcUrl", "gnowebUrl", "bouncerPath", "vaultPath", "ownerAddress", "requestLimit", "gasFee", "gasWanted"].forEach(function (name) {
      if (form.elements[name]) form.elements[name].value = state.settings[name] == null ? "" : state.settings[name];
    });
  }

  function syncOwnerInputs() {
    var owner = effectiveOwner();
    ["#landing-demo-form", "#simulator-form", "#approval-action-form", "#approval-execute-form"].forEach(function (selector) {
      var form = $(selector);
      if (form && form.elements.owner && owner && !form.elements.owner.value) form.elements.owner.value = owner;
    });
    ["#landing-demo-form", "#simulator-form", "#approval-action-form"].forEach(function (selector) {
      var form = $(selector);
      if (form && form.elements.target && !form.elements.target.value) form.elements.target.value = state.settings.vaultPath;
    });
    var policyForm = $("#policy-form");
    if (policyForm && !state.editingPolicyId) {
      if (!policyForm.elements.targetPath.value) policyForm.elements.targetPath.value = state.settings.vaultPath;
      if (!policyForm.elements.trustedTargets.value) policyForm.elements.trustedTargets.value = state.settings.vaultPath;
    }
  }

  function currentRoute() {
    var hash = window.location.hash.replace(/^#\/?/, "").split("?")[0];
    return ROUTES[hash] ? hash : "landing";
  }

  function renderRoute() {
    var route = currentRoute();
    document.body.dataset.route = route;
    $$("[data-view]").forEach(function (view) {
      view.hidden = view.getAttribute("data-view") !== route;
    });
    $$("[data-route-link]").forEach(function (link) {
      var active = link.getAttribute("data-route-link") === route;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    $("#route-title").textContent = ROUTES[route];
    $("#route-eyebrow").textContent = route === "landing" ? "Security infrastructure" : "BOUNCER console";
    document.title = "BOUNCER | " + ROUTES[route];
  }

  function submitterValue(event, fallback) {
    var submitter = event.submitter || document.activeElement;
    return submitter && submitter.value ? submitter.value : fallback;
  }

  function handleFormError(error) {
    toast(error.message || String(error), "bad");
  }

  function bindEvents() {
    window.addEventListener("hashchange", renderRoute);
    $("#connect-wallet").addEventListener("click", connectWallet);
    $("#refresh-data").addEventListener("click", refreshData);
    $("#close-action").addEventListener("click", function () { $("#action-panel").hidden = true; });
    $("#sign-action").addEventListener("click", signPreparedAction);
    $("#copy-command").addEventListener("click", function () {
      var command = $("#action-command");
      command.select();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(command.value).then(function () {
          toast("Gnokey command copied.", "ok");
        }).catch(function () {
          document.execCommand("copy");
          toast("Gnokey command copied.", "ok");
        });
      } else {
        document.execCommand("copy");
        toast("Gnokey command copied.", "ok");
      }
    });

    $("#landing-demo-form").addEventListener("submit", function (event) {
      event.preventDefault();
      runEvaluation(event.currentTarget, $("#landing-demo-result"));
    });

    $("#simulator-form").addEventListener("submit", function (event) {
      event.preventDefault();
      runEvaluation(event.currentTarget, $("#simulator-result"));
    });

    $$("[data-scenario]").forEach(function (button) {
      button.addEventListener("click", function () {
        $$("[data-scenario]").forEach(function (item) { item.classList.remove("active"); });
        button.classList.add("active");
        var form = $("#simulator-form");
        var scenario = button.getAttribute("data-scenario");
        var note = $("#scenario-note");
        if (scenario === "within-limit") {
          form.elements.amount.value = "10";
          note.textContent = "Scenario 1 assumes a 50 GNOT maximum and all other policies pass. Expected result: ALLOW. The realm decision is authoritative.";
        } else if (scenario === "above-limit") {
          form.elements.amount.value = "500";
          note.textContent = "Scenario 2 assumes a 50 GNOT maximum. Expected result: BLOCK. The realm decision is authoritative.";
        } else if (scenario === "blocklisted") {
          form.elements.amount.value = "10";
          note.textContent = "Scenario 3 uses the recipient you entered. Make sure that recipient is blocklisted in the owner policy. Expected result: BLOCK.";
          form.elements.recipient.focus();
        } else if (scenario === "approved") {
          form.elements.amount.value = "10";
          note.textContent = "Scenario 4 uses the recipient you entered. Make sure that recipient is approved and the amount is within policy. Expected result: ALLOW.";
          form.elements.recipient.focus();
        } else if (scenario === "paused") {
          form.elements.amount.value = "10";
          note.textContent = "Scenario 5 does not activate pause. It evaluates the current account state, so activate emergency pause first if you want to test the paused path. Expected result while paused: BLOCK.";
        }
        syncOwnerInputs();
      });
    });

    $("#policy-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var editing = !!state.editingPolicyId;
        prepareAction({
          label: editing ? "Update policy" : "Create policy",
          summary: editing
            ? "Update policy " + state.editingPolicyId + " in the BOUNCER realm. The realm derives the owner from the signer."
            : "Create a new policy in the BOUNCER realm. The realm derives the owner from the signer.",
          pkgPath: state.settings.bouncerPath,
          func: editing ? "UpdatePolicy" : "CreatePolicy",
          args: policyArgsFromForm(event.currentTarget, editing),
          sendUgnot: "0"
        });
      } catch (error) { handleFormError(error); }
    });

    $("#reset-policy-form").addEventListener("click", resetPolicyForm);

    $("#policy-pause-form").addEventListener("submit", function (event) {
      event.preventDefault();
      var data = new FormData(event.currentTarget);
      var policyIdValue = String(data.get("policyId") || "").trim();
      var paused = String(data.get("paused") || "true");
      if (!policyIdValue) { toast("Enter a policy ID.", "bad"); return; }
      prepareAction({
        label: paused === "true" ? "Emergency pause policy" : "Resume policy",
        summary: "Call SetPolicyEmergencyPause for policy " + policyIdValue + " with paused set to " + paused + ".",
        pkgPath: state.settings.bouncerPath,
        func: "SetPolicyEmergencyPause",
        args: [policyIdValue, paused],
        sendUgnot: "0"
      });
    });

    $("#pause-account").addEventListener("click", function () {
      prepareAction({
        label: "Activate emergency pause",
        summary: "Pause new authorization for the signing account. The realm derives the account from the signer.",
        pkgPath: state.settings.bouncerPath,
        func: "SetEmergencyPause",
        args: ["true"],
        sendUgnot: "0"
      });
    });

    $("#resume-account").addEventListener("click", function () {
      prepareAction({
        label: "Deactivate emergency pause",
        summary: "Resume authorization for the signing account. The realm derives the account from the signer.",
        pkgPath: state.settings.bouncerPath,
        func: "SetEmergencyPause",
        args: ["false"],
        sendUgnot: "0"
      });
    });

    $("#deposit-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var amount = parseGnotToUgnot(new FormData(event.currentTarget).get("amount"));
        prepareAction({
          label: "Deposit to protected vault",
          summary: "Deposit " + formatUgnot(amount) + " into the Protected Vault ledger for the signing account.",
          pkgPath: state.settings.vaultPath,
          func: "Deposit",
          args: [],
          sendUgnot: amount
        });
      } catch (error) { handleFormError(error); }
    });

    $("#transfer-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var data = new FormData(event.currentTarget);
        var requestId = validateRequestId(data.get("requestId"));
        var recipient = String(data.get("recipient") || "").trim();
        if (!isAddress(recipient)) throw new Error("Enter a valid recipient address.");
        var amount = parseGnotToUgnot(data.get("amount"));
        prepareAction({
          label: "Request protected transfer",
          summary: "Ask the Protected Vault to transfer " + formatUgnot(amount) + " to " + recipient + " under request " + requestId + ". BOUNCER must allow or approve it first.",
          pkgPath: state.settings.vaultPath,
          func: "RequestTransfer",
          args: [requestId, recipient, amount],
          sendUgnot: "0"
        });
      } catch (error) { handleFormError(error); }
    });

    $("#approval-action-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var data = new FormData(event.currentTarget);
        var owner = String(data.get("owner") || "").trim();
        var target = String(data.get("target") || "").trim();
        var requestId = validateRequestId(data.get("requestId"));
        if (!isAddress(owner)) throw new Error("Enter a valid request owner address.");
        if (!isRealmPath(target)) throw new Error("Enter a valid target realm path.");
        var decision = submitterValue(event, "approve");
        prepareAction({
          label: decision === "reject" ? "Reject request" : "Approve request",
          summary: (decision === "reject" ? "Reject" : "Approve") + " request " + requestId + " for owner " + owner + " and target " + target + ". The realm checks approver authorization and duplicates.",
          pkgPath: state.settings.bouncerPath,
          func: decision === "reject" ? "RejectRequest" : "ApproveRequest",
          args: [owner, target, requestId],
          sendUgnot: "0"
        });
      } catch (error) { handleFormError(error); }
    });

    $("#approval-execute-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var data = new FormData(event.currentTarget);
        var owner = String(data.get("owner") || "").trim();
        var requestId = validateRequestId(data.get("requestId"));
        var operation = submitterValue(event, "execute");
        if (operation === "cancel") {
          prepareAction({
            label: "Cancel pending vault transfer",
            summary: "Cancel pending vault request " + requestId + ". CancelPending uses the request ID only.",
            pkgPath: state.settings.vaultPath,
            func: "CancelPending",
            args: [requestId],
            sendUgnot: "0"
          });
          return;
        }
        if (!isAddress(owner)) throw new Error("Enter a valid request owner address for ExecuteApproved or SyncPending.");
        if (operation === "sync") {
          prepareAction({
            label: "Sync pending vault transfer",
            summary: "Sync pending vault request " + requestId + " for owner " + owner + ".",
            pkgPath: state.settings.vaultPath,
            func: "SyncPending",
            args: [owner, requestId],
            sendUgnot: "0"
          });
        } else {
          prepareAction({
            label: "Execute approved vault transfer",
            summary: "Execute approved vault request " + requestId + " for owner " + owner + ". The vault and BOUNCER recheck current rules before payment.",
            pkgPath: state.settings.vaultPath,
            func: "ExecuteApproved",
            args: [owner, requestId],
            sendUgnot: "0"
          });
        }
      } catch (error) { handleFormError(error); }
    });

    $("#settings-form").addEventListener("submit", function (event) {
      event.preventDefault();
      try {
        var data = new FormData(event.currentTarget);
        var next = {
          networkName: String(data.get("networkName") || "").trim(),
          chainId: String(data.get("chainId") || "").trim(),
          rpcUrl: trimSlash(String(data.get("rpcUrl") || "").trim()),
          gnowebUrl: trimSlash(String(data.get("gnowebUrl") || "").trim()),
          bouncerPath: String(data.get("bouncerPath") || "").trim(),
          vaultPath: String(data.get("vaultPath") || "").trim(),
          ownerAddress: String(data.get("ownerAddress") || "").trim(),
          requestLimit: parseNonNegativeInt(data.get("requestLimit"), "Activity request limit"),
          gasFee: parseNonNegativeInt(data.get("gasFee"), "Gas fee"),
          gasWanted: parseNonNegativeInt(data.get("gasWanted"), "Gas wanted")
        };
        if (!next.networkName || !next.chainId) throw new Error("Network name and chain ID are required.");
        if (!/^https?:\/\//i.test(next.rpcUrl)) throw new Error("RPC URL must start with http:// or https://.");
        if (!/^https?:\/\//i.test(next.gnowebUrl)) throw new Error("Gnoweb URL must start with http:// or https://.");
        if (!isRealmPath(next.bouncerPath)) throw new Error("BOUNCER realm path is invalid.");
        if (!isRealmPath(next.vaultPath)) throw new Error("Protected Vault realm path is invalid.");
        if (next.ownerAddress && !isAddress(next.ownerAddress)) throw new Error("Read owner address is invalid.");
        state.settings = Object.assign({}, state.settings, next);
        saveSettings();
        updateMetaTags();
        syncOwnerInputs();
        renderConnectionDetails();
        toast("Settings saved in this browser.", "ok");
        refreshData();
      } catch (error) { handleFormError(error); }
    });

    $("#reset-settings").addEventListener("click", function () {
      state.settings = Object.assign({}, DEFAULTS);
      saveSettings();
      fillSettingsForm();
      updateMetaTags();
      syncOwnerInputs();
      renderConnectionDetails();
      toast("Settings reset to Onyx defaults.", "ok");
      refreshData();
    });

    $("#activity-filter").addEventListener("change", renderActivity);

    document.addEventListener("click", function (event) {
      var target = event.target.closest ? event.target.closest("button") : null;
      if (!target) return;
      var policies = arrayFrom(state.data.policies, ["policies", "items", "data", "results"]) || [];

      if (target.hasAttribute("data-policy-edit")) {
        var policy = policies[Number(target.getAttribute("data-policy-edit"))];
        if (policy) fillPolicyForm(policy);
        return;
      }
      if (target.hasAttribute("data-policy-toggle")) {
        var togglePolicy = policies[Number(target.getAttribute("data-policy-toggle"))];
        if (!togglePolicy || !policyId(togglePolicy)) { toast("Policy ID unavailable.", "bad"); return; }
        var active = pick(togglePolicy, ["active", "isActive", "enabled"]);
        var isActive = active === true || String(active).toLowerCase() === "true";
        prepareAction({
          label: isActive ? "Deactivate policy" : "Activate policy",
          summary: "Set policy " + policyId(togglePolicy) + " active to " + String(!isActive) + ".",
          pkgPath: state.settings.bouncerPath,
          func: "SetPolicyActive",
          args: [String(policyId(togglePolicy)), String(!isActive)],
          sendUgnot: "0"
        });
        return;
      }
      if (target.hasAttribute("data-policy-pause")) {
        var pausePolicy = policies[Number(target.getAttribute("data-policy-pause"))];
        if (!pausePolicy || !policyId(pausePolicy)) { toast("Policy ID unavailable.", "bad"); return; }
        var pausedValue = pick(pausePolicy, ["emergencyPaused", "policyEmergencyPaused", "paused", "isEmergencyPaused"]);
        var isPaused = pausedValue === true || String(pausedValue).toLowerCase() === "true";
        prepareAction({
          label: isPaused ? "Resume policy" : "Emergency pause policy",
          summary: "Call SetPolicyEmergencyPause for policy " + policyId(pausePolicy) + " with paused set to " + String(!isPaused) + ".",
          pkgPath: state.settings.bouncerPath,
          func: "SetPolicyEmergencyPause",
          args: [String(policyId(pausePolicy)), String(!isPaused)],
          sendUgnot: "0"
        });
        return;
      }
      if (target.hasAttribute("data-policy-delete")) {
        var deletePolicy = policies[Number(target.getAttribute("data-policy-delete"))];
        if (!deletePolicy || !policyId(deletePolicy)) { toast("Policy ID unavailable.", "bad"); return; }
        prepareAction({
          label: "Delete policy",
          summary: "Delete policy " + policyId(deletePolicy) + ". Review carefully before signing.",
          pkgPath: state.settings.bouncerPath,
          func: "DeletePolicy",
          args: [String(policyId(deletePolicy))],
          sendUgnot: "0"
        });
        return;
      }

      var requestId = target.getAttribute("data-approve-request") || target.getAttribute("data-reject-request") ||
        target.getAttribute("data-execute-request") || target.getAttribute("data-sync-request") ||
        target.getAttribute("data-cancel-request");
      if (!requestId) return;
      var owner = target.getAttribute("data-request-owner") || effectiveOwner();
      var targetPath = target.getAttribute("data-request-target") || state.settings.vaultPath;

      if (target.hasAttribute("data-approve-request") || target.hasAttribute("data-reject-request")) {
        if (!isAddress(owner)) { toast("Request owner address is unavailable or invalid.", "bad"); return; }
        var reject = target.hasAttribute("data-reject-request");
        prepareAction({
          label: reject ? "Reject request" : "Approve request",
          summary: (reject ? "Reject" : "Approve") + " request " + requestId + " for owner " + owner + " and target " + targetPath + ".",
          pkgPath: state.settings.bouncerPath,
          func: reject ? "RejectRequest" : "ApproveRequest",
          args: [owner, targetPath, requestId],
          sendUgnot: "0"
        });
      } else if (target.hasAttribute("data-execute-request")) {
        if (!isAddress(owner)) { toast("Request owner address is required for ExecuteApproved.", "bad"); return; }
        prepareAction({
          label: "Execute approved vault transfer",
          summary: "Execute approved vault request " + requestId + " for owner " + owner + ".",
          pkgPath: state.settings.vaultPath,
          func: "ExecuteApproved",
          args: [owner, requestId],
          sendUgnot: "0"
        });
      } else if (target.hasAttribute("data-sync-request")) {
        if (!isAddress(owner)) { toast("Request owner address is required for SyncPending.", "bad"); return; }
        prepareAction({
          label: "Sync pending vault transfer",
          summary: "Sync pending vault request " + requestId + " for owner " + owner + ".",
          pkgPath: state.settings.vaultPath,
          func: "SyncPending",
          args: [owner, requestId],
          sendUgnot: "0"
        });
      } else if (target.hasAttribute("data-cancel-request")) {
        prepareAction({
          label: "Cancel pending vault transfer",
          summary: "Cancel pending vault request " + requestId + ". CancelPending uses the request ID only.",
          pkgPath: state.settings.vaultPath,
          func: "CancelPending",
          args: [requestId],
          sendUgnot: "0"
        });
      }
    });
  }

  function init() {
    fillSettingsForm();
    updateMetaTags();
    syncOwnerInputs();
    var transferForm = $("#transfer-form");
    if (transferForm && !transferForm.elements.requestId.value) {
      transferForm.elements.requestId.value = newRequestId("vault");
    }
    bindEvents();
    renderRoute();
    detectWallet();
    renderAll();
    refreshData();
    window.setTimeout(detectWallet, 600);
    window.setTimeout(detectWallet, 1800);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
