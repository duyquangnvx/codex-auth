import { oxlintConfig } from "@duyquangnvx/repo-check/oxlint";

const CALLER_CONFIGURES =
  "This library takes its configuration from its caller, never from process.env. Add a parameter to the Entry point the caller passes instead.";

export default oxlintConfig({
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: [
          { name: "process", message: CALLER_CONFIGURES },
          { name: "node:process", message: CALLER_CONFIGURES },
        ],
      },
    ],
  },
});
