$ bun run analyst ask "What was MRR by tier last month?" --chart pie
--- stdout
--- stderr
$ bun apps/cli/src/bin.ts ask "What was MRR by tier last month?" --chart pie
{
  "error": {
    "code": "invalid_input",
    "message": "Input does not match the contract.",
    "issues": [
      {
        "path": "chart",
        "message": "Invalid option: expected one of \"bar\"|\"line\"|\"none\""
      }
    ]
  }
}
error: script "analyst" exited with code 1
--- exit 1
