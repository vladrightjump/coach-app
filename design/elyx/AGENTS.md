# Working in this Elyx project

- Imports go one way: tokens and icons, then `design/controls`, `design/blocks`, `design/screens`.
- Use tokens for colors, sizes and text styles. Never import `tokens/colors.dark.elyx` from a design file.
- Card colors mean the kind of training and are the same in both themes. Text on them is `on-card`.
- Files that show text load both Onest fonts with `use`; without it the command line tool falls back to Inter.
- The approved titles are weight 650. The project uses Onest SemiBold (600), the nearest named style.
- After a change, run `elyx diagnostics .` and `elyx render <file> --output <png>`, and look at the picture.
