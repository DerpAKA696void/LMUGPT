export const supportedLanguages = Object.freeze(['auto', 'en', 'zh-TW', 'zh-CN']);

// Match browser/OS locale tags without guessing a user's language from a path.
export function normalizeLocale(value, fallback = 'en') {
  if (typeof value !== 'string') return fallback;
  const parts = value.trim().replaceAll('_', '-').toLowerCase().split('-');
  if (parts[0] === 'en') return 'en';
  if (parts[0] !== 'zh') return fallback;
  if (parts.includes('hant')) return 'zh-TW';
  if (parts.includes('hans')) return 'zh-CN';
  return parts.some(p => ['tw', 'hk', 'mo'].includes(p)) ? 'zh-TW' : 'zh-CN';
}

export function resolveLocale(language, requestedLocale) {
  return supportedLanguages.includes(language) && language !== 'auto'
    ? language : normalizeLocale(requestedLocale);
}

const messages = {
  standard: ['標準', 'Standard', '标准'],
  priority: ['快速', 'Fast', '快速'],
  subscription: ['ChatGPT 訂閱', 'ChatGPT subscription', 'ChatGPT 订阅'],
  modelsUpdated: ['模型清單已更新', 'Model list updated', '模型列表已更新'],
  settingsSaved: ['已儲存，從下一次請求生效', 'Saved. Applies to the next request.', '已保存，从下一次请求生效'],
  languageSaved: ['介面語言已更新', 'Interface language updated', '界面语言已更新'],
  modelsSynced: ['已同步 {count} 個模型到 Antigravity', 'Synced {count} models to Antigravity', '已同步 {count} 个模型到 Antigravity'],
  testPassed: ['連線測試通過', 'Connection test passed', '连接测试通过'],
  testDifferent: ['模型已回覆，文字與預期不同', 'The model replied, but the text differed from the expected response.', '模型已回复，文字与预期不同'],
  reloadModels: ['請先重新讀取帳號模型', 'Refresh your account models first.', '请先重新读取账号模型'],
  requestTooLarge: ['請求過大', 'The request is too large.', '请求过大'],
  loadModels: ['請先讀取帳號模型', 'Load your account models first.', '请先读取账号模型'],
  invalidModelSettings: ['模型設定格式無法辨識', 'The model settings format could not be read.', '无法识别模型设置格式'],
  invalidCatalog: ['模型清單格式無法辨識', 'The model list format could not be read.', '无法识别模型列表格式'],
  modelNotFound: ['找不到模型', 'Model not found.', '找不到模型'],
  selectModel: ['請選擇模型', 'Choose a model.', '请选择模型'],
  unsupportedEffort: ['這個模型不支援所選的思考強度', 'This model does not support the selected reasoning effort.', '这个模型不支持所选的思考强度'],
  unsupportedTier: ['這個模型不支援所選的速度', 'This model does not support the selected speed.', '这个模型不支持所选的速度'],
  invalidEnabled: ['模型啟用狀態不正確', 'The model enabled setting is invalid.', '模型启用状态不正确'],
  invalidPreference: ['模型偏好設定格式無法辨識', 'The model preference format is invalid.', '无法识别模型偏好设置格式'],
  staleEffort: ['這個模型不支援所選的思考強度；請重新選擇或使用模型預設並儲存設定', 'The saved reasoning effort is no longer supported. Choose a supported value or the model default, then save.', '这个模型不支持所选的思考强度；请重新选择或使用模型默认值并保存设置'],
  staleTier: ['這個模型不支援所選的速度；請重新選擇或使用標準服務並儲存設定', 'The saved speed is no longer supported. Choose a supported value or standard service, then save.', '这个模型不支持所选的速度；请重新选择或使用标准服务并保存设置'],
  unsupportedLanguage: ['不支援所選的介面語言', 'The selected interface language is not supported.', '不支持所选的界面语言'],
  streamIncomplete: ['串流未完成，請勿將此回覆視為成功', 'The response stream did not finish. This response is incomplete.', '流式响应未完成，请勿将此回复视为成功'],
  emptyRetryPaused: ['連續兩次空回覆，已暫停相同請求。請於一分鐘後重試或修改訊息。','Two empty responses. Retry in one minute or change the message.','连续两次空回复，已暂停相同请求。请于一分钟后重试或修改消息。'],
  emptyResponse: ['服務回傳空回覆，未視為成功。','The service returned no usable output.','服务返回空回复，未视为成功。'],
  timeout: ['請求逾時。請降低思考強度或稍後重試。', 'The request timed out. Lower the reasoning effort or try again later.', '请求超时。请降低思考强度或稍后重试。'],
  cancelled: ['請求已取消或連線中斷。', 'The request was cancelled or the connection was interrupted.', '请求已取消或连接中断。'],
  signInRequired: ['請先連接 ChatGPT 帳號，再執行測試。', 'Connect your ChatGPT account before running a test.', '请先连接 ChatGPT 账号，再运行测试。'],
  authorizationRequired: ['尚未取得 ChatGPT 訂閱使用授權，請重新授權。', 'ChatGPT subscription access was not granted. Authorize your account again.', '尚未取得 ChatGPT 订阅使用授权，请重新授权。'],
  authorizationFailed: ['登入授權未完成或已失效，請重新授權。', 'Sign-in authorization is incomplete or expired. Authorize your account again.', '登录授权未完成或已失效，请重新授权。'],
  upstreamRejected: ['OpenAI 請求失敗（{status}）；請檢查額度、模型與速度權限', 'OpenAI rejected the request ({status}). Check your allowance and access to this model and speed.', 'OpenAI 请求失败（{status}）；请检查额度、模型与速度权限'],
  catalogRejected: ['讀取模型失敗（{status}）', 'Could not load models ({status}).', '读取模型失败（{status}）'],
  upstreamFailed: ['上游服務拒絕請求，請檢查額度與授權後重試。', 'The service rejected the request. Check your allowance and authorization, then try again.', '上游服务拒绝请求，请检查额度与授权后重试。'],
  incompleteResponse: ['服務未完成回覆，請稍後重試。', 'The service did not complete the response. Try again later.', '服务未完成回复，请稍后重试。'],
  invalidFormat: ['請求或回覆格式無法辨識，請重新整理後重試。', 'The request or response format could not be read. Refresh the panel and try again.', '无法识别请求或回复格式，请刷新后重试。'],
  invalidRequest: ['請求設定不正確，請檢查後重試。', 'The request settings are invalid. Check them and try again.', '请求设置不正确，请检查后重试。'],
  requestFailed: ['請求未完成。請檢查連線與授權，稍後再試。', 'The request did not complete. Check your connection and authorization, then try again.', '请求未完成。请检查连接与授权，稍后再试。'],
  invalidHost: ['無效的橋接主機', 'Invalid bridge host.', '无效的桥接主机'],
  invalidOrigin: ['無效的請求來源', 'Invalid request origin.', '无效的请求来源'],
  unauthorized: ['尚未取得橋接存取權，請重新開啟面板。', 'Bridge access is not authorized. Reopen the panel.', '尚未取得桥接访问权限，请重新打开面板。'],
  notFound: ['找不到此功能', 'Not found.', '找不到此功能']
};

export function message(key, locale = 'zh-TW', values = {}) {
  const index = {'zh-TW': 0, en: 1, 'zh-CN': 2}[normalizeLocale(locale)];
  const template = messages[key]?.[index] ?? messages.requestFailed[index];
  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

const validationKeys = ['reloadModels', 'requestTooLarge', 'loadModels', 'invalidModelSettings', 'invalidCatalog', 'modelNotFound', 'selectModel', 'unsupportedEffort', 'unsupportedTier', 'staleEffort', 'staleTier', 'invalidEnabled', 'invalidPreference', 'unsupportedLanguage', 'streamIncomplete'];
export function validationMessageKey(text) {
  return validationKeys.find(key => messages[key].includes(text));
}
const errorKeys = {EMPTY_RETRY_PAUSED:'emptyRetryPaused',EMPTY_RESPONSE:'emptyResponse',UPSTREAM_FAILED:'upstreamFailed',TIMEOUT:'timeout', CANCELLED:'cancelled', SIGN_IN_REQUIRED:'signInRequired', AUTHORIZATION_REQUIRED:'authorizationRequired', AUTHORIZATION_FAILED:'authorizationFailed', INCOMPLETE_RESPONSE:'incompleteResponse', INVALID_FORMAT:'invalidFormat', REQUEST_FAILED:'requestFailed'};

// Only known messages and a three-digit HTTP status may cross into the panel.
// Persisted metrics retain their original values; language changes affect views.
export function localizeErrorInfo(info, locale = 'zh-TW') {
  let key = errorKeys[info?.errorCode] || 'requestFailed';
  let values = {};
  if (info?.errorCode === 'INVALID_REQUEST') key = validationMessageKey(info.error) || 'invalidRequest';
  if (info?.errorCode === 'UPSTREAM_REJECTED') {
    const catalog = /^讀取模型失敗（(\d{3})）$/.exec(info.error || '');
    const response = /^OpenAI 請求失敗（(\d{3})）；請檢查額度、模型與速度權限$/.exec(info.error || '');
    key = catalog ? 'catalogRejected' : response ? 'upstreamRejected' : 'upstreamFailed';
    values = {status: (catalog || response)?.[1]};
  }
  return {error:message(key, locale, values), errorCode:info?.errorCode || 'REQUEST_FAILED'};
}
