import { onRequest as __api_interest_js_onRequest } from "/Users/varianthome/Documents/GitHub/Liberty-Ascent/functions/api/interest.js"
import { onRequest as __api_use_cases_js_onRequest } from "/Users/varianthome/Documents/GitHub/Liberty-Ascent/functions/api/use-cases.js"

export const routes = [
    {
      routePath: "/api/interest",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_interest_js_onRequest],
    },
  {
      routePath: "/api/use-cases",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_use_cases_js_onRequest],
    },
  ]