export class LiveApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "LiveApiError";
    this.code = code;
    this.status = status;
  }
}

export class ContractError extends Error {
  readonly issues: string[];

  constructor(message: string, issues: string[]) {
    super(message);
    this.name = "ContractError";
    this.issues = issues;
  }
}
