const settingsPanel = document.getElementById('settingsPanel');
const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
const appUrlInput = document.getElementById('appUrlInput');
const apiKeyInput = document.getElementById('apiKeyInput');
const saveConfigBtn = document.getElementById('saveConfigBtn');

const saveLinkForm = document.getElementById('saveLinkForm');
const titleInput = document.getElementById('titleInput');
const urlInput = document.getElementById('urlInput');
const submitBtn = document.getElementById('submitBtn');
const statusBox = document.getElementById('statusBox');

function showStatus(type, message) {
  statusBox.className = `status ${type}`;
  statusBox.textContent = message;
  statusBox.classList.remove('hidden');
}

function normalizeBaseUrl(rawUrl) {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed;
  }
}

async function init() {
  const { gtdAppUrl = '', gtdApiKey = '' } = await chrome.storage.sync.get([
    'gtdAppUrl',
    'gtdApiKey'
  ]);

  appUrlInput.value = gtdAppUrl;
  apiKeyInput.value = gtdApiKey;

  if (!gtdAppUrl || !gtdApiKey) {
    settingsPanel.classList.remove('hidden');
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    if (tab.title) titleInput.value = tab.title;
    if (tab.url) urlInput.value = tab.url;
  }
}

toggleSettingsBtn.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

saveConfigBtn.addEventListener('click', async () => {
  const gtdAppUrl = normalizeBaseUrl(appUrlInput.value);
  const gtdApiKey = apiKeyInput.value.trim();

  if (!gtdAppUrl || !gtdApiKey) {
    showStatus('error', 'Introduce la URL de tu app y tu API Key.');
    return;
  }

  await chrome.storage.sync.set({ gtdAppUrl, gtdApiKey });
  settingsPanel.classList.add('hidden');
  showStatus('success', 'Configuración guardada.');
});

saveLinkForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const { gtdAppUrl = '', gtdApiKey = '' } = await chrome.storage.sync.get([
    'gtdAppUrl',
    'gtdApiKey'
  ]);

  if (!gtdAppUrl || !gtdApiKey) {
    settingsPanel.classList.remove('hidden');
    showStatus('error', 'Configura primero la URL de tu app y tu API Key.');
    return;
  }

  const url = urlInput.value.trim();
  const title = titleInput.value.trim();
  if (!url) return;

  submitBtn.disabled = true;
  submitBtn.textContent = 'Guardando...';
  statusBox.classList.add('hidden');

  try {
    const response = await fetch(`${normalizeBaseUrl(gtdAppUrl)}/api/links`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': gtdApiKey
      },
      body: JSON.stringify({ url, title })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Error HTTP ${response.status}`);
    }

    showStatus('success', 'Enlace guardado en "Ver más tarde".');
  } catch (err) {
    showStatus('error', err.message || 'No se pudo guardar el enlace.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Guardar en Ver más tarde';
  }
});

init();
