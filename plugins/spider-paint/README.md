# spider-paint

spider-paint brings a browser-native 3D workshop, built on the 3Draft engine, into the conversation. Claude opens the real
spider-paint editor inline, builds a model with declarative modeling steps, reads back what you changed by hand, and edits
the same scene you see.

## What it includes

- **The spider-paint MCP server**: a remote server that needs no sign-in. It relays modeling steps; the geometry is computed
  in your browser, inside the editor.
- **The spider-paint skill**: when and how Claude uses the workshop. It opens one workshop, reads its state before every
  change, and edits that same workshop instead of opening a new one.
- **Thirteen modeling skills**: low-poly, hard-surface, architectural, organic, character, reference, scene
  composition, scientific, procedural, face materials, mesh topology, scale and proportions, and geometry validation.
  Claude reads the fitting one before it models anything bigger than a box.

## Try it

- "Open spider-paint and put a cube on a workbench."
- "Model an eight-legged mechanical spider."
- "Build a small house with a pitched roof."
- "Fly to Betelgeuse."

## Good to know

- A workshop lives in the server's memory and ends after two hours without use, or when the server restarts. Claude
  can reopen the last saved state of a model.
- The editor's own buttons and keys are its interface; Claude does not add panels or shortcuts to it.
