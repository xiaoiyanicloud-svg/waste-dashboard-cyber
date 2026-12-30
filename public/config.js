// 离线演示使用独立的示例数据。服务部署时可在本文件调整，无需重新构建。
window.WASTE_DASHBOARD_CONFIG = {
  mode: "mock",       // 切换为 "http" 后只使用接口，不回退到示例值
  apiBase: "/api/waste/v1",
  timeoutMs: 12000
};
