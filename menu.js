'use strict';
// Menus are scoped to ChatGPT. Only the action ID is sent to the content script.
const sites = ['https://chatgpt.com/*', 'https://chat.openai.com/*'];
const actions = [
  ['selected', '复制选区到飞书', ['selection']],
  ['unit', '复制所在公式或整张表格', ['page','image','selection','link']],
  ['answer', '复制整条回答到飞书', ['page','image','selection','link']]
];
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const [id,title,contexts] of actions)
      chrome.contextMenus.create({id, title, contexts, documentUrlPatterns: sites});
  });
});
chrome.contextMenus.onClicked.addListener((info,tab) => {
  if (tab?.id == null || !actions.some(a => a[0] === info.menuItemId)) return;
  chrome.tabs.sendMessage(tab.id, {fcAction: info.menuItemId}, {frameId:0}).catch(() => {
    // A tab that predates installation needs refreshing.
    chrome.action.setBadgeBackgroundColor({tabId:tab.id,color:'#a4420a'}).catch(() => {});
    chrome.action.setBadgeText({tabId:tab.id,text:'刷新'}).catch(() => {});
  });
});
