import { Answers } from "../ui/Answers.tsx";
import { TextPage } from "./Site.tsx";

export const HelpPage = () => (
  <TextPage title="Help" lead="What to do when something does not go as expected.">
    <Answers />
  </TextPage>
);
