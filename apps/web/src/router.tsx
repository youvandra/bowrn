import { Outlet, type RouteObject, ScrollRestoration } from "react-router";
import { LandingPage } from "./landing/LandingPage.tsx";
import { BrokenPage } from "./site/BrokenPage.tsx";
import { NotFoundPage } from "./site/NotFoundPage.tsx";
import { Letterbox } from "./ui/letterbox/Letterbox.tsx";
import { Toaster } from "./ui/Toaster.tsx";

const Everything = () => (
  <>
    <Outlet />
    <Toaster />
    <ScrollRestoration />
  </>
);

/** The first page of a visit is still on its way. */
const FirstWait = () => (
  <div role="status" className="grid h-dvh place-items-center">
    <Letterbox
      pose="loading"
      tone="paper"
      className="appear-late size-72 mask-radial-from-40% mask-radial-to-70%"
    />
  </div>
);

/** Pages that bring more code with them load on their own, so the website stays light. */
const document = () =>
  import("./site/DocumentPage.tsx").then(({ DocumentPage: Component }) => ({ Component }));

export const routes: RouteObject[] = [
  {
    element: <Everything />,
    errorElement: <BrokenPage />,
    hydrateFallbackElement: <FirstWait />,
    children: [
      { path: "/", element: <LandingPage /> },
      {
        path: "/docs",
        lazy: () => import("./site/DocsPage.tsx").then(({ DocsPage: Component }) => ({ Component })),
      },
      {
        path: "/guides",
        lazy: () => import("./site/GuidesPage.tsx").then(({ GuidesPage: Component }) => ({ Component })),
      },
      { path: "/guides/:name", lazy: document },
      { path: "/terms", lazy: document },
      { path: "/privacy", lazy: document },
      { path: "/risks", lazy: document },
      {
        path: "/status",
        lazy: () => import("./site/StatusPage.tsx").then(({ StatusPage: Component }) => ({ Component })),
      },
      {
        path: "/app/*",
        lazy: () => import("./app/routes.tsx").then(({ AppRoutes: Component }) => ({ Component })),
      },
      {
        path: "/pay",
        lazy: () => import("./pay/PayPage.tsx").then(({ PayPage: Component }) => ({ Component })),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
