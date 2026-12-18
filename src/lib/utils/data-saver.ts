// Mode économie de données : le choix du visiteur s'il en a fait un, sinon ce que dit sa connexion.
// Lu aussi par src/lib/security/headers.ts : aucun import par alias ici.

// Le nom date du temps où le mode ne concernait que la carte : le changer ferait oublier les choix.
export const STORAGE_KEY = "plantelemonde.map.data-saver";

/** Posé sur <html> quand le mode est actif : les styles et les scripts s'y fient. */
export const DATA_SAVER_ATTRIBUTE = "data-saver";

/**
 * Exécuté dans <head>, avant le premier affichage : il marque la page, puis retire aux photos
 * différées leurs grandes versions à mesure qu'elles arrivent. Placé après la feuille de style, il
 * l'attend : les gros scripts de la page attendent avec lui et lui laissent le débit (mesuré : en
 * fin de page, le premier affichage recule d'une seconde en 3G lente). Même décision que
 * `dataSaverEnabled`, ce que vérifie un test. Le modifier change `DATA_SAVER_BOOT_HASH`.
 */
export const DATA_SAVER_BOOT_SCRIPT = `(function(){var d=document.documentElement,a="${DATA_SAVER_ATTRIBUTE}",c,n=navigator.connection||{};try{c=localStorage.getItem("${STORAGE_KEY}")}catch(e){}if(c==="on"||(c!=="off"&&(n.saveData===true||n.effectiveType==="2g"||n.effectiveType==="slow-2g")))d.setAttribute(a,"");function s(i){if(i.getAttribute("loading")==="lazy"){i.removeAttribute("srcset");i.removeAttribute("sizes")}}new MutationObserver(function(l){if(!d.hasAttribute(a))return;l.forEach(function(m){m.addedNodes.forEach(function(e){if(e.nodeName==="IMG")s(e);else if(e.querySelectorAll)e.querySelectorAll("img").forEach(s)})})}).observe(d,{childList:true,subtree:true})})()`;

/** Autorise ce script, et lui seul, sur les pages à nonce. Un test la recalcule. */
export const DATA_SAVER_BOOT_HASH = "sha256-Seund3vM51LdDcXiSNPf4zp6vPbm/Sy4M9y3PT6oov8=";

/** Ce que `navigator.connection` dit, là où le navigateur le propose. */
export type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

export function isWeakConnection(connection: ConnectionInfo | null | undefined): boolean {
  if (!connection) return false;
  return connection.saveData === true || connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

/** Le choix mémorisé, ou `null` s'il n'y en a pas. */
export function readChoice(storage: () => ReadableStorage): boolean | null {
  try {
    const value = storage().getItem(STORAGE_KEY);
    return value === "on" ? true : value === "off" ? false : null;
  } catch {
    // Stockage refusé (navigation privée, réglage du navigateur) : pas de choix mémorisé.
    return null;
  }
}

export function saveChoice(storage: () => WritableStorage, enabled: boolean): void {
  try {
    storage().setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Stockage refusé : le choix vaudra pour cette visite seulement.
  }
}

/** Marque la page, et allège les photos différées qui ne sont pas encore arrivées. */
export function applyDataSaver(enabled: boolean, root: HTMLElement = document.documentElement): void {
  root.toggleAttribute(DATA_SAVER_ATTRIBUTE, enabled);
  if (!enabled) return;
  for (const image of root.querySelectorAll<HTMLImageElement>('img[loading="lazy"][srcset]')) {
    // Une photo déjà reçue n'est pas redemandée : elle coûterait deux fois.
    if (image.complete) continue;
    image.removeAttribute("srcset");
    image.removeAttribute("sizes");
  }
}

export function dataSaverEnabled(choice: boolean | null, connection: ConnectionInfo | null | undefined): boolean {
  return choice ?? isWeakConnection(connection);
}
