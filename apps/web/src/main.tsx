import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { routes } from "./router.tsx";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root.");

const font = document.createElement("link");
font.rel = "stylesheet";
font.href = document.querySelector<HTMLLinkElement>("#font")?.href ?? "";
document.head.append(font);

const router = createBrowserRouter(routes);
const app = (
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);

if (root.hasChildNodes()) {
  // The page came as HTML. It stays on the screen until the code of its route is here to take it over.
  await new Promise<void>((resolve) => {
    if (router.state.initialized) return resolve();
    const stop = router.subscribe(({ initialized }) => {
      if (!initialized) return;
      stop();
      resolve();
    });
  });
  hydrateRoot(root, app);
} else createRoot(root).render(app);
