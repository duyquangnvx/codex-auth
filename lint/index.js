import glossaryTerms from "./rules/glossary-terms.js";
import maxFileTokens from "./rules/max-file-tokens.js";
import noComments from "./rules/no-comments.js";
import noPassThrough from "./rules/no-pass-through.js";
import noProcessEnv from "./rules/no-process-env.js";
import relativeImportTs from "./rules/relative-import-ts.js";
import requireDisableDescription from "./rules/require-disable-description.js";

export default {
  meta: { name: "local" },
  rules: {
    "glossary-terms": glossaryTerms,
    "max-file-tokens": maxFileTokens,
    "no-comments": noComments,
    "no-pass-through": noPassThrough,
    "no-process-env": noProcessEnv,
    "relative-import-ts": relativeImportTs,
    "require-disable-description": requireDisableDescription,
  },
};
