## ADDED Requirements

### Requirement: One public address
Everything an AI model needs to write a working template SHALL be available at one public address, `https://kynepix.web.app/kit/`, served with the web app. It SHALL need no account and no cookies, SHALL be plain text that any program can read, and SHALL also be found from `/llms.txt`.

#### Scenario: Asking an AI
- **WHEN** someone asks an AI model to make a Kynepix template and gives it only the kit's address
- **THEN** the model can find the format, the API, the rules and examples at that address

### Requirement: Complete in one document
The kit SHALL be one self-contained document covering the `.kxt` format and its text form, the whole template API, the definition's schema, the rules that the check enforces and why, complete examples, and a checklist. It SHALL stay small enough for a model to read in full.

#### Scenario: Model that reads one page
- **WHEN** a model reads only the kit's address and no other page
- **THEN** it has all it needs to write a template that passes the import check

### Requirement: Text form of a template
The app SHALL import a template written as one Markdown text, either from a `.kxt.md` file or pasted into the import dialog, and SHALL turn it into a normal `.kxt`. Each entry of the package SHALL be one fenced block named by its path.

#### Scenario: Pasted answer
- **WHEN** the user pastes an AI model's answer into the import dialog
- **THEN** the template is checked and installed like any `.kxt` file

### Requirement: Always correct
The kit SHALL be generated from the same types, schema and examples the app uses, on every build of the web app. Every example in it SHALL import and pass the checks in CI. Earlier versions of the kit SHALL stay available at their own addresses.

#### Scenario: API changes
- **WHEN** the template API gains a feature
- **THEN** the next published kit describes it, and its examples still pass
