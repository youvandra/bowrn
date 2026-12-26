import { createBrowserRouter } from "react-router";
import { BrokenPage } from "./landing/BrokenPage.tsx";
import { HelpPage } from "./landing/HelpPage.tsx";
import { LandingPage } from "./landing/LandingPage.tsx";
import { NotFoundPage } from "./landing/NotFoundPage.tsx";

export const router = createBrowserRouter([
  {
    errorElement: <BrokenPage />,
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/help", element: <HelpPage /> },
      // The wallet loads on its own, so the website stays light.
      {
        path: "/app/*",
        lazy: () => import("./app/routes.tsx").then(({ AppRoutes: Component }) => ({ Component })),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
