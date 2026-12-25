// Erreurs de l'application. Le navigateur ne reçoit que le code (et, pour une saisie invalide,
// les noms des champs) : le message et la cause restent dans les journaux du serveur.

export const errorStatus = {
  VALIDATION_FAILED: 400,
  INVALID_CODE: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  CAPTCHA_REQUIRED: 403,
  /** Action sensible : le mot de passe doit avoir été confirmé depuis peu. */
  REAUTH_REQUIRED: 403,
  /** Fermé pour le moment par les réglages de l'administration. */
  FEATURE_CLOSED: 403,
  ACCOUNT_SUSPENDED: 403,
  INVALID_ORIGIN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  /** Cinq boutiques sont déjà ouvertes. */
  SHOP_LIMIT: 409,
  /** Une boutique de cette personne existe déjà dans cette localité. */
  SHOP_LOCALITY_TAKEN: 409,
  /** Il faut un arbre approuvé pour ouvrir une boutique. */
  TREE_REQUIRED: 403,
  /** La boutique n'est pas ouverte : ni publication ni modification de ses produits. */
  SHOP_INACTIVE: 403,
  /** Quinze produits actifs au maximum par boutique. */
  PRODUCT_LIMIT: 409,
  /** Un envoi différé appartient à un autre compte que celui de la session. */
  ACCOUNT_MISMATCH: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof errorStatus;

type AppErrorOptions = {
  /** Pour les journaux, jamais pour la réponse. */
  message?: string;
  cause?: unknown;
  /** Champs en défaut, pour une saisie invalide. Des noms, jamais des valeurs. */
  fields?: readonly string[];
  retryAfterSeconds?: number;
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly fields: readonly string[] | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    super(options.message ?? code, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  get status(): number {
    return errorStatus[this.code];
  }
}

/** Ce qui peut être dit d'une erreur au navigateur. */
export type PublicError = {
  code: ErrorCode;
  fields?: readonly string[];
  retryAfterSeconds?: number;
};

export function toPublicError(error: AppError): PublicError {
  return {
    code: error.code,
    ...(error.fields ? { fields: error.fields } : {}),
    ...(error.retryAfterSeconds !== undefined ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
  };
}
