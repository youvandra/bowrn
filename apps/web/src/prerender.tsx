import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from "react-router";
import { routes } from "./router.tsx";

const handler = createStaticHandler(routes);

/** One page as HTML, so it can be read before its code runs, and by programs that never run it. */
export async function render(path: string): Promise<string> {
  const context = await handler.query(new Request(new URL(path, "http://localhost")));
  if (context instanceof Response) throw new Error(`${path} leads somewhere else.`);
  const [failure] = Object.values(context.errors ?? {});
  if (failure && path !== "/404") throw failure;
  return renderToString(
    <StrictMode>
      <StaticRouterProvider
        router={createStaticRouter(handler.dataRoutes, context)}
        context={context}
        hydrate={false}
      />
    </StrictMode>,
  );
}
