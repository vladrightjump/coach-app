# Working in this Elyx project

- Imports go one way: tokens and icons, then `design/controls`, `design/blocks`, `design/screens`, `design/flows`.
- Use tokens for colors, sizes and text styles. Never import `tokens/colors.dark.elyx` from a design file.
- Card colors mean the kind of training and are the same in both themes. Text on them is `on-card`.
- Files that show text load both Onest fonts with `use`; without it the command line tool falls back to Inter.
- The approved titles are weight 650. The project uses Onest SemiBold (600), the nearest named style.
- After a change, run `elyx diagnostics .` and `elyx render <file> --output <png>`, and look at the picture.
- Arrows live in the flow files, as `connections` on the placed screens. Placed screens must be top-level layers, or the arrows are not drawn.
- Small marks on white, such as the dots in the week, use the `mark-` colors. The pale card colors are too faint there.
- `board` and `when` are reserved words, and a layer must not share its name with an import in the same file.
