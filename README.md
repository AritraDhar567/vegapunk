# Night Shift

Autonomous overnight AI agent team built with **Tirion** (Sonar) and **Omega** (Future AGI) for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift).

## Prerequisites

- **Node.js** >= 22.18.0
- **Tirion** CLI & Desktop (`tirion --version`)
- **Omega** CLI (`omega --version`) and SDK packages (`@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory`)
- **SonarQube Cloud** project connected to this public GitHub repository

## Setup

1. Copy `.env.example` to `.env` and fill in your API keys (`NVIDIA_API_KEY`, `SONAR_TOKEN`, etc.).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Verify both tools:
   ```bash
   omega doctor
   tirion doctor
   ```
4. Connect Tirion to SonarQube Cloud:
   ```bash
   tirion
   # inside Tirion: /config vortex
   ```
   Or headlessly:
   ```bash
   printf '%s' "$SONAR_TOKEN" | tirion vortex setup --cloud eu --organization <ORG> --project <PROJECT_KEY>
   ```

## AI Coding Tools Used

- **Tirion** (primary coding agent)
- **Antigravity** (initial environment & workspace setup)
