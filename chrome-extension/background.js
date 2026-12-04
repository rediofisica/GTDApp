const MENU_ID = 'gtd-save-link';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Guardar en GTD Ver más tarde',
    contexts: ['page', 'link']
  });
});

function flashBadge(text, color) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 2500);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  const { gtdAppUrl = '', gtdApiKey = '' } = await chrome.storage.sync.get([
    'gtdAppUrl',
    'gtdApiKey'
  ]);

  if (!gtdAppUrl || !gtdApiKey) {
    flashBadge('CFG', '#f59e0b');
    return;
  }

  const targetUrl = info.linkUrl || info.pageUrl || tab?.url;
  const targetTitle = info.linkUrl ? '' : (tab?.title || '');

  if (!targetUrl) return;

  try {
    let baseUrl = gtdAppUrl.trim().replace(/\/+$/, '');
    try {
      baseUrl = new URL(baseUrl).origin;
    } catch {}
    const res = await fetch(`${baseUrl}/api/links`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': gtdApiKey
      },
      body: JSON.stringify({ url: targetUrl, title: targetTitle })
    });

    if (!res.ok) throw new Error('HTTP error');
    flashBadge('OK', '#10b981');
  } catch {
    flashBadge('ERR', '#ef4444');
  }
});
