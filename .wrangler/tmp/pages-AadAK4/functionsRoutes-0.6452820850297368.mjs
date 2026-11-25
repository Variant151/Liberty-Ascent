import { onRequest as __api_interest_js_onRequest } from "/Users/varianthome/Documents/GitHub/Liberty-Ascent/functions/api/interest.js"

export const routes = [
    {
      routePath: "/api/interest",
      mountPath: "/api",
      method: "",
      middlewares: [],
      modules: [__api_interest_js_onRequest],
    },
  ]