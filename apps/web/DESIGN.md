# PAAREDI interface

PAAREDI is a working portal for RW and kelurahan staff. The records view prioritizes finding and correcting a household record. Reports make the active RW and reference date explicit. Indonesian labels follow the vocabulary in the repository PRD.

The implemented theme uses the documented Silver Mist canvas, dotted grid, neutral surfaces, charcoal text, and cream selection. The original V3 asset directory was unavailable, so the token file captures a provisional implementation of the documented values. The compact left rail and bottom mobile dock share route definitions. At narrow widths the dock exposes a native dialog for the full menu.

| Component | Anatomy and states | Accessibility and motion |
| --- | --- | --- |
| Button | Label with optional icon, primary or quiet or destructive treatment, pressed, focus, disabled and pending | Native button or labeled link. Keep touch controls at 44px. Use 0.97 press feedback and visible focus. |
| Form field | Label, input, optional text and validation feedback | Native input type, explicit invalid state and textual errors. Preserve input after recoverable errors. |
| Records table | Search, scope filters, semantic headers, row action and pagination | Local horizontal scrolling and accessible sort targets. Keep previous rows during refresh. Offer compact row spacing and a reset action for empty results. |
| Dialog and menu | Title, content and decisions | Native dialog manages modal focus, Escape, and focus return. Destructive actions require deliberate confirmation. |
| Status | Skeleton, inline status, or persistent error and recovery | Announce operation status. Skeleton appears after 150ms and becomes static after eight seconds. Stop animation at completion or when reduced motion is requested. |
| Report | Date and district filters with count, chart or grouped table | Use a readable data table for chart values. Label units and date. Scope figures on the server. |
| Workbook preview | File chooser, issue list, counts and confirm action | Display errors with row and field. A commit requires valid input and any duplicate acknowledgement. |

Motion for Vue handles the portal arrival and contextual transitions, with CSS for press states and loader pulses. Emil Kowalski’s guidance was applied to duration, meaning, interruption, and reduced motion. Impeccable’s Operate review favors clear fields, table hierarchy, and accessible decisions. The detector flags the Inter-first font stack as overused. The PRD explicitly specifies that stack for Silver Mist and the fallback fonts remain local.
