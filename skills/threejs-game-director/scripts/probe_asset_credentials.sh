#!/usr/bin/env bash
set -euo pipefail

# Prints exactly one line per key in the form KEY=SET or KEY=MISSING.
# The literal SET/MISSING tokens are a contract the skills quote verbatim in
# reports, so callers can tell a real credential blocker from an assumption.
PROBE_SNIPPET='
  report_key() {
    if [ -n "${2:-}" ]; then
      printf "%s=SET\n" "$1"
    else
      printf "%s=MISSING\n" "$1"
    fi
  }
  report_key TRIPO_API_KEY "${TRIPO_API_KEY:-}"
  report_key GEMINI_API_KEY "${GEMINI_API_KEY:-}"
  report_key ELEVENLABS_API_KEY "${ELEVENLABS_API_KEY:-}"
'

if command -v zsh >/dev/null 2>&1; then
  zsh -lc '
    source "$HOME/.zprofile" >/dev/null 2>&1 || true
    source "$HOME/.zshrc" >/dev/null 2>&1 || true
    '"$PROBE_SNIPPET"
else
  # Many distributions' ~/.bashrc returns early unless the shell is interactive,
  # hiding exports below that guard, so this shell must be interactive (-i).
  # setsid detaches it from the terminal so job control cannot stop the probe.
  detach=()
  if setsid -w true >/dev/null 2>&1; then
    detach=(setsid -w)
  fi
  # Profiles may print to stdout; keep only the contract lines.
  output="$(${detach[@]+"${detach[@]}"} bash -lic '
    source "$HOME/.bashrc" >/dev/null 2>&1 || true
    '"$PROBE_SNIPPET" </dev/null 2>/dev/null || true)"
  for key in TRIPO_API_KEY GEMINI_API_KEY ELEVENLABS_API_KEY; do
    # The process environment still counts if a profile aborted the shell.
    if [[ $'\n'"$output"$'\n' == *$'\n'"$key=SET"$'\n'* || -n "${!key:-}" ]]; then
      printf '%s=SET\n' "$key"
    else
      printf '%s=MISSING\n' "$key"
    fi
  done
fi
