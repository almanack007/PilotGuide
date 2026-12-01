# TranZact workflow knowledge

Use this repository for approved, reusable training steps. Keep customer recordings, live document examples, personal data and private source links in the internal review folder.

## Sales and Purchase draft guides

| Step | Purchase Order | Order Confirmation | Verify on screen |
| --- | --- | --- | --- |
| 1 | Open All Modules | Open All Modules | The module drawer is visible. |
| 2 | Open Sales & Purchase | Open Sales & Purchase | The Sales & Purchase transactions page loads. |
| 3 | Select Create Document | Select Create Document | The document choice appears. |
| 4 | Choose Purchase Order | Choose Order Confirmation | The supplier or buyer picker appears. |
| 5 | Choose the supplier | Choose the buyer | The matching create form opens. |
| 6 | Add items and complete required fields | Add items and complete required fields | Enter a quantity greater than zero for every line and remove unused lines. |
| 7 | Review and select Save Draft | Review and select Save Draft | The saved record opens with Draft status and can be found from the list. |

The first four steps are navigation. The user selects parties, enters business values and saves. Test each locator and fallback in the current TranZact UI. Sample document numbers and company-specific configuration do not belong in the shared rules.

The [runtime catalog](../extension/knowledge/catalog.mjs) supplies short intent descriptions to the extension and OpenAI router. The [screen rules](../extension/point.js) resolve local TranZact controls and read page progression. The model returns a supported workflow ID or an unsupported result. It has no browser tools and cannot invent a clickable target.

## Adding a workflow

1. Review an approved recording or written source and record the source and timestamp in the internal index.
2. Document exact UI labels, roles, preconditions, success signals and failure cases. Retest in a current sandbox.
3. Add a compact intent, packaged instructions and checked screen rules once approved. Keep customer data and secrets out of the rule and prompt.
4. Test mid-flow resumption, permissions, alternate screens and failure handling before release.
