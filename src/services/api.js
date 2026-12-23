// API Configuration
// Use runtime config for Cloud Run compatibility
// "__BACKEND_URL__" is an unreplaced placeholder (local dev), so ignore it.
const runtimeUrl = window.RUNTIME_CONFIG?.BACKEND_URL;
const hasRuntimeUrl = runtimeUrl && !runtimeUrl.startsWith('__');
const API_BASE_URL = hasRuntimeUrl
  ? runtimeUrl
  : process.env.REACT_APP_BACKEND_URL || 'http://localhost:5000';

// Log backend URL for debugging
console.log('🔗 Backend URL:', API_BASE_URL);

// API Endpoints
export const API_ENDPOINTS = {
  PROCESS_FORM: `${API_BASE_URL}/process-form`,
  PROJECT_PLAN: `${API_BASE_URL}/project-plan`,
  PROJECT_CHAT: `${API_BASE_URL}/project-chat`,
  PROJECT_REPLAN: `${API_BASE_URL}/project-replan`,
  PROJECT_VIVA: `${API_BASE_URL}/project-viva`,
  USE_CASES: `${API_BASE_URL}/use-cases`,
  PROGRESS_REPORT: `${API_BASE_URL}/progress-report`,
  CAREER_KIT: `${API_BASE_URL}/career-kit`,
  NOVELTY_CHECK: `${API_BASE_URL}/novelty-check`,
  HEALTH: `${API_BASE_URL}/health`,
};

// Export base URL for any custom usage
export const BASE_URL = API_BASE_URL;
