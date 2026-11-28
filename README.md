# ECHOSHIFT
### Digital Forensics & Evidence Intelligence Platform

ECHOSHIFT is a digital forensics platform designed to examine digital evidence, reconstruct incident timelines, analyze relationships between artifacts, and support structured forensic investigations.

The platform provides an interactive investigation environment with evidence analysis, integrity verification, consistency checking, and forensic reporting capabilities.

## Core Capabilities

- **Evidence Explorer** — Examine and organize digital evidence.
- **Evidence DNA** — Generate evidence fingerprints and integrity information.
- **Evidence Graph** — Visualize relationships between artifacts and entities.
- **Incident Timeline** — Reconstruct events in chronological order.
- **Consistency Engine** — Identify inconsistencies across evidence.
- **Attack Reversal** — Explore possible incident sequences and attack paths.
- **Reconstruction Lab** — Analyze and reconstruct investigative scenarios.
- **Forensic Reports** — Generate structured investigation reports.
- **Investigation Assistant** — Access contextual, rules-based investigative assistance.

## Technology Stack

- React
- TypeScript
- Vite
- Tailwind CSS
- React Flow
- Vitest

## Project Structure

```text
ECHOSHIFT/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── pages/
│   │   ├── sections/
│   │   └── views/
│   ├── e2e/
│   ├── tests/
│   ├── package.json
│   └── vite.config.ts
│
├── .gitignore
└── README.md
```

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

```bash
git clone https://github.com/keshavdhanuka098/echoshift.git
cd echoshift/frontend
npm install
```

### Development

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

### Testing

```bash
npm run typecheck
npm test
npm run build
```

## Evidence Integrity

ECHOSHIFT incorporates SHA-256 hashing for evidence integrity verification. Evidence processing and investigation data are handled through the current browser-based application architecture.

## Development

ECHOSHIFT is under active development. Additional platform components and services will be introduced as the project evolves.

---

**ECHOSHIFT**  
*Digital Forensics. Evidence Intelligence. Incident Reconstruction.*
