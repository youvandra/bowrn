import { createBrowserRouter, Navigate, Outlet, ScrollRestoration } from "react-router";
import { LandingPage } from "./landing/LandingPage.tsx";
import { BrokenPage } from "./site/BrokenPage.tsx";
import { HelpPage } from "./site/HelpPage.tsx";
import { NotFoundPage } from "./site/NotFoundPage.tsx";

const Everything = () => (
  <>
    <Outlet />
    <ScrollRestoration />
  </>
);

/** Pages that bring more code with them load on their own, so the website stays light. */
const document = () =>
  import("./site/DocumentPage.tsx").then(({ DocumentPage: Component }) => ({ Component }));

export const router = createBrowserRouter([
  {
    element: <Everything />,
    errorElement: <BrokenPage />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/help", element: <HelpPage /> },
      { path: "/docs", element: <Navigate to="/docs/quickstart" replace /> },
      { path: "/docs/:name", lazy: document },
      { path: "/terms", lazy: document },
      { path: "/privacy", lazy: document },
      { path: "/risks", lazy: document },
      {
        path: "/status",
        lazy: () => import("./site/StatusPage.tsx").then(({ StatusPage: Component }) => ({ Component })),
      },
      {
        path: "/developers",
        lazy: () =>
          import("./site/DevelopersPage.tsx").then(({ DevelopersPage: Component }) => ({ Component })),
      },
      {
        path: "/app/*",
        lazy: () => import("./app/routes.tsx").then(({ AppRoutes: Component }) => ({ Component })),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
