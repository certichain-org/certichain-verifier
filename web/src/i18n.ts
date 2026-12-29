/**
 * web/src/i18n.ts — Textos de la página del verificador en español, inglés, alemán y francés (VR-2).
 * Un solo diccionario; un test exige las mismas claves en los 4 idiomas. Francés: espacio fino de no separación
 * (U+00A0) antes de « : ? ! ; ». Los textos se insertan siempre con textContent.
 */

export const LANGS = ['es', 'en', 'de', 'fr'] as const;
export type Lang = (typeof LANGS)[number];

export function pickLang(navLang: string | undefined | null): Lang {
  const base = String(navLang ?? '').toLowerCase().slice(0, 2);
  return (LANGS as readonly string[]).includes(base) ? (base as Lang) : 'en';
}

const NB = ' ';
const RELEASES = 'https://github.com/certichain-org/certichain-verifier/releases';

type State = { title: string; explain: string; todo: string };
export interface Messages {
  langName: string;
  langLabel: string;
  brandSub: string;
  title: string;
  lead: string;
  facts: [string, string, string];
  step1: { title: string; help: string; drop: string; or: string };
  step2: { title: string; help: string; drop: string; or: string };
  choose: string;
  change: string;
  ready: string;
  verify: string;
  verifying: string;
  hashing: string;
  advanced: { summary: string; rpcLabel: string; rpcHint: string; identityLabel: string; identityPlaceholder: string };
  errors: { identityJson: string; tooLarge: string; failed: string; missing: string; notPackage: string };
  /** Paquete leído, falta el original (registro de un archivo); y el botón que vuelve sin perder el paquete. */
  noFile: State;
  pickFile: string;
  pickFiles: string;
  states: Record<'VALID_MATCH' | 'MISMATCH' | 'INVALID_PROOF' | 'UNVERIFIED' | 'BLOCKCHAIN_UNAVAILABLE' | 'MATCH_CHAIN_NOT_REFRESHED', State>;
  todoTitle: string;
  labels: { file: string; uci: string; registered: string; registeredNote: string; hash: string; yourHash: string; network: string; issuer: string; validity: string; accountEmail: string };
  finalized: string;
  notFinalized: string;
  block: string;
  issuerAuthorized: string;
  validityInForce: string;
  validityExpired: string;
  validityNote: string;
  /** Sello del email del titular (PROTOCOL §6.2): un texto por resultado + la nota de alcance. */
  emailSeal: { match: string; mismatch: string; not_included: string; unverified: string; note: string; verifiedOn: string };
  /** Grupos de archivos (PROTOCOL §6.3). Los títulos cuentan «{ok} de {n}» para valer igual con uno que con varios. */
  group: {
    step2: { title: string; help: string; drop: string; or: string };
    choose: string;
    selected: string;
    list: { title: string; help: string; drop: string; or: string };
    content: string;
    title: string;
    size: string;
    hash: string;
    registeredNote: string;
    listLabel: string;
    listStatus: Record<'match' | 'mismatch' | 'not_included', string>;
    filesTitle: string;
    file: Record<'match' | 'not_in_set' | 'undetermined' | 'unreadable', string>;
    inList: string;
    filesNote: string;
    check: string;
    /** Válido sin firma: solo con un archivo de pruebas. */
    validUnsigned: string;
    noneTitle: string;
    /** Varios archivos elegidos para un registro de uno solo. */
    oneFile: State;
    states: Record<'valid' | 'mismatch' | 'offline' | 'noFiles' | 'listNeeded' | 'unreadable' | 'unsupported', State>;
  };
  unnamed: string;
  checksSummary: string;
  checks: Record<string, string>;
  status: Record<'pass' | 'fail' | 'pending' | 'skipped' | 'unavailable', string>;
  download: string;
  again: string;
  manual: {
    title: string;
    steps: [string, string, string, string];
    resultsTitle: string;
    results: { valid: [string, string]; mismatch: [string, string]; invalid: [string, string]; unavailable: [string, string] };
    checksTitle: string;
    checksBody: string;
    scopeTitle: string;
    scopeBody: string;
    groupTitle: string;
    groupBody: string;
  };
  authentic: { title: string; before: string; link: string; after: string };
  footer: { protocol: string; license: string; source: string };
}

const CHECK_IDS = ['package', 'file_hash', 'manifest', 'manifest_signature', 'chain_id', 'contract', 'network', 'receipt', 'event', 'onchain_file_hash', 'metadata_hash', 'issuer', 'finality', 'revocation'] as const;
const checks = (v: string[]): Record<string, string> => Object.fromEntries(CHECK_IDS.map((id, i) => [id, v[i]!]));

const es: Messages = {
  langName: 'Español',
  langLabel: 'Idioma',
  brandSub: 'Verificador independiente',
  title: 'Comprueba un registro de CertiChain sin depender de nadie',
  lead: 'Esta página funciona sola, en tu equipo. Calcula la huella de tu archivo, comprueba la firma del Paquete de Evidencia y consulta la blockchain directamente. Los servidores de CertiChain no intervienen.',
  facts: ['Tu archivo no sale de tu equipo', 'Funciona sin instalar nada', 'Código abierto (licencia MIT)'],
  step1: { title: 'Elige el Paquete de Evidencia', help: 'El archivo CC-….zip que descargaste de CertiChain, sin descomprimir. Si lo extrajiste para abrir esta página, elige igualmente el .zip.', drop: 'Arrastra el .zip aquí', or: 'o elígelo con el botón' },
  step2: { title: 'Elige el archivo original', help: 'El archivo que se registró (foto, PDF, video…). Se analiza aquí mismo y nunca se envía a ningún sitio.', drop: 'Arrastra el archivo aquí', or: 'o elígelo con el botón' },
  choose: 'Elegir archivo',
  change: 'Cambiar',
  ready: 'listo',
  verify: 'Verificar',
  verifying: 'Verificando…',
  hashing: 'Calculando la huella… {pct} %',
  advanced: {
    summary: 'Opciones avanzadas (nodos de la blockchain)',
    rpcLabel: 'Nodos RPC de Polygon (uno por línea, se prueban en orden)',
    rpcHint: 'Por defecto se consultan nodos públicos de Polygon, que pueden ver tu dirección IP y qué transacción consultas. Para mayor privacidad, usa tu propio nodo.',
    identityLabel: 'Identidad esperada (JSON, opcional)',
    identityPlaceholder: 'Déjalo vacío para exigir la identidad publicada de CertiChain (Polygon, cadena 137).',
  },
  errors: {
    identityJson: 'La identidad esperada no es un JSON válido.',
    tooLarge: 'El Paquete de Evidencia es demasiado grande (más de 70 MB): no es un paquete de CertiChain.',
    failed: 'No se pudo verificar: {error}',
    missing: 'Elige primero el Paquete de Evidencia: el archivo CC-….zip, sin descomprimir.',
    notPackage: 'Este archivo no es un Paquete de Evidencia de CertiChain. Elige el archivo CC-….zip tal como lo descargaste, sin descomprimirlo ni volver a comprimirlo. ¿Es tu Copia segura? El paquete está dentro: extrae de ella el archivo CC-….zip.',
  },
  noFile: { title: 'Falta elegir el archivo original', explain: 'El paquete ya está elegido. Falta el archivo que quieres comprobar.', todo: 'Elige el archivo original y vuelve a pulsar Verificar.' },
  pickFile: 'Elegir el archivo original',
  pickFiles: 'Elegir los archivos originales',
  states: {
    VALID_MATCH: { title: 'Válido: el archivo coincide', explain: 'Es exactamente el archivo registrado. La firma de CertiChain y el registro en la blockchain son auténticos.', todo: 'Puedes descargar el informe para adjuntarlo como constancia de esta comprobación.' },
    MISMATCH: { title: 'No coincide: no es el archivo registrado', explain: 'El registro es auténtico, pero el archivo que elegiste tiene otra huella. Aunque se vea igual, al menos un byte es distinto.', todo: 'Comprueba que elegiste la versión original, sin editar, comprimir ni convertir. Al reenviar fotos por mensajería o guardar un PDF de nuevo, el archivo cambia.' },
    INVALID_PROOF: { title: 'Prueba no válida', explain: 'La firma, la transacción, el evento o el propio paquete no superaron la validación.', todo: 'No confíes en este paquete. Pide a quien te lo envió que lo descargue de nuevo desde su cuenta de CertiChain.' },
    UNVERIFIED: { title: 'Sin verificar', explain: 'No hay datos suficientes para concluir.', todo: 'Elige el Paquete de Evidencia (.zip) y el archivo original, y vuelve a pulsar Verificar.' },
    BLOCKCHAIN_UNAVAILABLE: { title: 'Blockchain no disponible', explain: 'No se pudo consultar la red. Esto no significa que el registro sea falso.', todo: 'Inténtalo de nuevo en unos minutos, o usa otro nodo en las opciones avanzadas.' },
    MATCH_CHAIN_NOT_REFRESHED: { title: 'Coincide, pero sin consultar la blockchain', explain: 'El archivo y el manifiesto firmado coinciden, pero no se pudo actualizar el estado en la blockchain. Esto no significa que el registro sea falso.', todo: 'Vuelve a verificar con conexión para confirmar el estado actual en la blockchain.' },
  },
  todoTitle: 'Qué puedes hacer',
  labels: { file: 'Archivo', uci: 'Registro', registered: 'Registrado en la blockchain', registeredNote: 'El archivo existía, a más tardar, en esta fecha.', hash: 'Huella SHA-256', yourHash: 'Huella de tu archivo', network: 'Red', issuer: 'Emisor', validity: 'Vigencia declarada', accountEmail: 'Email del titular' },
  finalized: 'definitivo',
  notFinalized: 'aún no definitivo',
  block: 'bloque',
  issuerAuthorized: 'autorizado en esa fecha',
  validityInForce: 'vigente hasta el {date}',
  validityExpired: 'vencida el {date}',
  validityNote: 'La vigencia la declaró quien registró el archivo; nunca cambia el resultado.',
  emailSeal: {
    match: '{email} — coincide con el email sellado y firmado en el registro',
    mismatch: 'El email incluido en el paquete no coincide con el sello firmado, así que no se muestra.',
    not_included: 'El registro tiene un email sellado, pero este paquete se descargó sin él.',
    unverified: 'No se pudo comprobar: la firma del manifiesto no se verificó.',
    note: 'Prueba que el registro se hizo desde una cuenta que controlaba este email{date}. No verifica la identidad de una persona y nunca cambia el resultado.',
    verifiedOn: ' (email verificado el {date})',
  },
  group: {
    step2: { title: 'Elige uno o varios archivos originales', help: 'Este paquete es de un grupo de {n} archivos. Elige los que quieras comprobar: se analizan aquí mismo y nunca se envían a ningún sitio.', drop: 'Arrastra los archivos aquí', or: 'o elígelos con el botón' },
    choose: 'Elegir archivos',
    selected: '{n} archivos',
    list: { title: 'Lista de archivos (.txt)', help: 'Este paquete no incluye la lista del grupo. Si quien registró los archivos te dio su Lista de archivos, agrégala aquí.', drop: 'Arrastra la lista aquí', or: 'o elígela con el botón' },
    content: 'Contenido registrado',
    title: 'Grupo de {n} archivos',
    size: 'tamaño total declarado: {size}',
    hash: 'Huella SHA-256 del grupo',
    registeredNote: 'Los archivos del grupo existían, a más tardar, en esta fecha.',
    listLabel: 'Lista de archivos',
    listStatus: { match: 'Reproduce la huella registrada', mismatch: 'No reproduce la huella registrada, así que no se usó. Puede estar incompleta, alterada o en un formato más nuevo.', not_included: 'No está en este paquete' },
    filesTitle: 'Tus archivos',
    file: { match: 'Está en el registro', not_in_set: 'No está en el registro', undetermined: 'Sin confirmar', unreadable: 'No se pudo leer' },
    inList: 'En la lista: {path}',
    filesNote: 'La huella demuestra el contenido de cada archivo. Los nombres y las carpetas de la lista son informativos.',
    check: 'Los archivos elegidos forman parte del grupo registrado',
    validUnsigned: 'Lo que elegiste forma parte del grupo registrado, sin un solo byte cambiado. El registro en la blockchain es auténtico. Este archivo de pruebas no lleva la firma de CertiChain; el Paquete de Evidencia sí.',
    noneTitle: 'No coincide. Archivos en el registro: {ok} de {n}',
    oneFile: { title: 'Elige un solo archivo', explain: 'Este registro es de un solo archivo, y elegiste varios.', todo: 'Elige solo el archivo original y vuelve a pulsar Verificar.' },
    states: {
      valid: { title: 'Válido. Archivos en el registro: {ok} de {n}', explain: 'Lo que elegiste forma parte del grupo registrado, sin un solo byte cambiado. La firma de CertiChain y el registro en la blockchain son auténticos.', todo: 'Puedes descargar el informe para adjuntarlo como constancia de esta comprobación.' },
      mismatch: { title: 'No todo coincide. Archivos en el registro: {ok} de {n}', explain: 'El registro es auténtico, pero lo marcado como «No está en el registro» no forma parte del grupo. Aunque se vea igual, al menos un byte es distinto.', todo: 'Comprueba que elegiste los originales, sin editar, comprimir ni convertir. Al reenviar fotos por mensajería, el archivo cambia. Si elegiste un .zip con los archivos, extráelos primero.' },
      offline: { title: 'Coincide, pero sin consultar la blockchain', explain: 'Lo que elegiste forma parte del grupo firmado, pero no se pudo actualizar el estado en la blockchain. Esto no significa que el registro sea falso.', todo: 'Vuelve a verificar con conexión para confirmar el estado actual en la blockchain.' },
      noFiles: { title: 'Falta elegir los archivos', explain: 'Este registro es de un grupo de {n} archivos.', todo: 'El paquete ya está elegido. Elige uno o varios de los archivos originales y vuelve a pulsar Verificar.' },
      listNeeded: { title: 'Sin confirmar. Archivos en el registro: {ok} de {n}', explain: 'Falta una Lista de archivos válida, así que no se puede saber si lo marcado como «Sin confirmar» está en el grupo. Eso no significa que no esté.', todo: 'Pide a quien registró el grupo su Paquete de Evidencia o su Lista de archivos (.txt). El paquete que se descarga de la página pública no trae la lista.' },
      unreadable: { title: 'Sin confirmar. Archivos en el registro: {ok} de {n}', explain: 'Hay archivos que no se pudieron leer. Quizá solo están en la nube, o elegiste una carpeta.', todo: 'Descárgalos a tu equipo y elígelos de nuevo.' },
      unsupported: { title: 'Sin confirmar', explain: 'Este registro usa un formato de grupo más nuevo que este verificador.', todo: 'Descarga la última versión del verificador en la dirección que aparece en «¿Es este el verificador auténtico?».' },
    },
  },
  unnamed: 'Archivo sin nombre visible',
  checksSummary: 'Ver las {n} comprobaciones',
  checks: checks(['El paquete se leyó de forma segura', 'La huella del archivo coincide con la registrada', 'Estructura y versión del manifiesto', 'Firma del manifiesto (Ed25519, clave vigente en esa fecha)', 'Red (identificador de cadena)', 'Contrato de registro de CertiChain', 'Blockchain accesible', 'Recibo de la transacción', 'Evento de registro de este certificado', 'Huella del archivo anclada en la blockchain', 'Huella de los metadatos anclada en la blockchain', 'Emisor autorizado en esa fecha', 'Bloque definitivo', 'No revocado']),
  status: { pass: 'Superada', fail: 'Fallida', pending: 'Pendiente', skipped: 'Omitida', unavailable: 'No disponible' },
  download: 'Descargar informe (JSON)',
  again: 'Verificar otro archivo',
  manual: {
    title: 'Cómo se usa',
    steps: ['Ten a mano el Paquete de Evidencia (.zip) y el archivo original.', 'Elige los dos en los pasos 1 y 2.', 'Pulsa Verificar. Tarda unos segundos (más si el archivo es muy grande).', 'Lee el resultado. Si lo necesitas, descarga el informe para adjuntarlo.'],
    resultsTitle: 'Qué significa cada resultado',
    results: {
      valid: ['Válido', 'Es el archivo registrado y la prueba es auténtica.'],
      mismatch: ['No coincide', 'La prueba es auténtica, pero el archivo es otro.'],
      invalid: ['Prueba no válida', 'El paquete fue alterado o no es de CertiChain.'],
      unavailable: ['Blockchain no disponible', 'No se pudo consultar la red. No significa que sea falso: inténtalo más tarde.'],
    },
    checksTitle: 'Qué comprueba exactamente',
    checksBody: 'Que la huella SHA-256 de tu archivo es la registrada; que el manifiesto lo firmó CertiChain con una clave vigente en esa fecha; y que la transacción existe en Polygon, en el contrato de CertiChain, en un bloque definitivo y sin revocar.',
    scopeTitle: 'Qué no prueba',
    scopeBody: 'El registro demuestra que el archivo existía en esa fecha y que no cambió. No acredita por sí solo la autoría, la titularidad ni la veracidad del contenido.',
    groupTitle: 'Si el registro es de un grupo de archivos',
    groupBody: 'Elige el Paquete de Evidencia y uno o varios archivos del grupo: verás el resultado de cada uno. Si el paquete se descargó de la página pública del registro, no trae la lista de archivos: agrega también la Lista de archivos (.txt). El registro no demuestra que el grupo esté completo.',
  },
  authentic: { title: '¿Es este el verificador auténtico?', before: 'Compara la huella SHA-256 de este archivo con la publicada en ', link: RELEASES, after: '. Si coinciden, es exactamente el código publicado.' },
  footer: { protocol: 'Protocolo CertiChain-Evidence v1.0', license: 'Licencia MIT · se ofrece tal cual, sin garantías', source: 'Código fuente' },
};

const en: Messages = {
  langName: 'English',
  langLabel: 'Language',
  brandSub: 'Independent verifier',
  title: 'Check a CertiChain registration without relying on anyone',
  lead: 'This page works on its own, on your device. It computes your file’s fingerprint, checks the Evidence Package signature and queries the blockchain directly. CertiChain’s servers are not involved.',
  facts: ['Your file never leaves your device', 'Nothing to install', 'Open source (MIT license)'],
  step1: { title: 'Choose the Evidence Package', help: 'The CC-….zip file you downloaded from CertiChain, not extracted. If you extracted it to open this page, still choose the .zip.', drop: 'Drop the .zip here', or: 'or choose it with the button' },
  step2: { title: 'Choose the original file', help: 'The file that was registered (photo, PDF, video…). It is analyzed right here and never sent anywhere.', drop: 'Drop the file here', or: 'or choose it with the button' },
  choose: 'Choose file',
  change: 'Change',
  ready: 'ready',
  verify: 'Verify',
  verifying: 'Verifying…',
  hashing: 'Computing fingerprint… {pct}%',
  advanced: {
    summary: 'Advanced options (blockchain nodes)',
    rpcLabel: 'Polygon RPC endpoints (one per line, tried in order)',
    rpcHint: 'By default public Polygon nodes are used; they can see your IP address and which transaction you check. For more privacy, use your own node.',
    identityLabel: 'Expected identity (JSON, optional)',
    identityPlaceholder: 'Leave empty to require CertiChain’s published identity (Polygon, chain 137).',
  },
  errors: {
    identityJson: 'The expected identity is not valid JSON.',
    tooLarge: 'The Evidence Package is too large (more than 70 MB): it is not a CertiChain package.',
    failed: 'Could not verify: {error}',
    missing: 'Choose the Evidence Package first: the CC-….zip file, not extracted.',
    notPackage: 'This file is not a CertiChain Evidence Package. Choose the CC-….zip file exactly as you downloaded it, without extracting or zipping it again. Is it your Safe Copy? The package is inside: extract the CC-….zip file from it.',
  },
  noFile: { title: 'Choose the original file to check', explain: 'The package is already chosen. The file you want to check is missing.', todo: 'Choose the original file, then press Verify again.' },
  pickFile: 'Choose the original file',
  pickFiles: 'Choose the original files',
  states: {
    VALID_MATCH: { title: 'Valid — the file matches', explain: 'It is exactly the registered file. CertiChain’s signature and the blockchain record are authentic.', todo: 'You can download the report and attach it as a record of this check.' },
    MISMATCH: { title: 'Mismatch — this is not the registered file', explain: 'The registration is authentic, but the file you chose has a different fingerprint. Even if it looks the same, at least one byte differs.', todo: 'Make sure you chose the original version, not edited, compressed or converted. Forwarding photos through messaging apps or saving a PDF again changes the file.' },
    INVALID_PROOF: { title: 'Invalid proof', explain: 'The signature, the transaction, the event or the package itself failed validation.', todo: 'Do not rely on this package. Ask whoever sent it to download it again from their CertiChain account.' },
    UNVERIFIED: { title: 'Unverified', explain: 'There is not enough data to conclude.', todo: 'Choose the Evidence Package (.zip) and the original file, then press Verify again.' },
    BLOCKCHAIN_UNAVAILABLE: { title: 'Blockchain unavailable', explain: 'The network could not be reached. This does not mean the registration is fake.', todo: 'Try again in a few minutes, or use another node in the advanced options.' },
    MATCH_CHAIN_NOT_REFRESHED: { title: 'Matches, but the blockchain was not queried', explain: 'The file and the signed manifest match, but the blockchain status could not be refreshed. This does not mean the registration is fake.', todo: 'Verify again with a connection to confirm the current blockchain status.' },
  },
  todoTitle: 'What you can do',
  labels: { file: 'File', uci: 'Registration', registered: 'Recorded on the blockchain', registeredNote: 'The file existed no later than this date.', hash: 'SHA-256 fingerprint', yourHash: 'Your file’s fingerprint', network: 'Network', issuer: 'Issuer', validity: 'Declared validity', accountEmail: 'Account holder’s email' },
  finalized: 'final',
  notFinalized: 'not final yet',
  block: 'block',
  issuerAuthorized: 'authorized at that date',
  validityInForce: 'valid until {date}',
  validityExpired: 'expired on {date}',
  validityNote: 'Validity was declared by whoever registered the file; it never changes the result.',
  emailSeal: {
    match: '{email} — matches the email sealed and signed in the registration',
    mismatch: 'The email included in the package does not match the signed seal, so it is not shown.',
    not_included: 'The registration has a sealed email, but this package was downloaded without it.',
    unverified: 'Could not be checked: the manifest signature was not verified.',
    note: 'It proves the registration was made from an account that controlled this email{date}. It does not verify a person’s identity and never changes the result.',
    verifiedOn: ' (email verified on {date})',
  },
  group: {
    step2: { title: 'Choose one or more original files', help: 'This package covers a group of {n} files. Choose the ones you want to check: they are analyzed right here and never sent anywhere.', drop: 'Drop the files here', or: 'or choose them with the button' },
    choose: 'Choose files',
    selected: '{n} files',
    list: { title: 'File list (.txt)', help: 'This package does not include the list of the group. If whoever registered the files gave you their File list, add it here.', drop: 'Drop the list here', or: 'or choose it with the button' },
    content: 'Registered content',
    title: 'Group of {n} files',
    size: 'declared total size: {size}',
    hash: 'SHA-256 fingerprint of the group',
    registeredNote: 'The files in the group existed no later than this date.',
    listLabel: 'File list',
    listStatus: { match: 'Reproduces the registered fingerprint', mismatch: 'It does not reproduce the registered fingerprint, so it was not used. It may be incomplete, altered or in a newer format.', not_included: 'Not in this package' },
    filesTitle: 'Your files',
    file: { match: 'In the registration', not_in_set: 'Not in the registration', undetermined: 'Not confirmed', unreadable: 'Could not be read' },
    inList: 'In the list: {path}',
    filesNote: 'The fingerprint proves the content of each file. Names and folders in the list are informative.',
    check: 'The chosen files are part of the registered group',
    validUnsigned: 'What you chose is part of the registered group, without a single byte changed. The blockchain record is authentic. This proofs file does not carry CertiChain’s signature; the Evidence Package does.',
    noneTitle: 'No match. Files in the registration: {ok} of {n}',
    oneFile: { title: 'Choose only one file', explain: 'This registration covers a single file, and you chose several.', todo: 'Choose only the original file, then press Verify again.' },
    states: {
      valid: { title: 'Valid. Files in the registration: {ok} of {n}', explain: 'What you chose is part of the registered group, without a single byte changed. CertiChain’s signature and the blockchain record are authentic.', todo: 'You can download the report and attach it as a record of this check.' },
      mismatch: { title: 'Not everything matches. Files in the registration: {ok} of {n}', explain: 'The registration is authentic, but anything marked “Not in the registration” is not part of the group. Even if it looks the same, at least one byte differs.', todo: 'Make sure you chose the originals, not edited, compressed or converted. Forwarding photos through messaging apps changes the file. If you chose a .zip containing the files, extract them first.' },
      offline: { title: 'Matches, but the blockchain was not queried', explain: 'What you chose is part of the signed group, but the blockchain status could not be refreshed. This does not mean the registration is fake.', todo: 'Verify again with a connection to confirm the current blockchain status.' },
      noFiles: { title: 'Choose the files to check', explain: 'This registration covers a group of {n} files.', todo: 'The package is already chosen. Choose one or more of the original files, then press Verify again.' },
      listNeeded: { title: 'Not confirmed. Files in the registration: {ok} of {n}', explain: 'A valid File list is missing, so it is not possible to tell whether anything marked “Not confirmed” is in the group. That does not mean it is not.', todo: 'Ask whoever registered the group for their Evidence Package or their File list (.txt). The package downloaded from the public page does not contain the list.' },
      unreadable: { title: 'Not confirmed. Files in the registration: {ok} of {n}', explain: 'Some files could not be read. They may exist only in the cloud, or you chose a folder.', todo: 'Download them to your device and choose them again.' },
      unsupported: { title: 'Not confirmed', explain: 'This registration uses a group format newer than this verifier.', todo: 'Download the latest version of the verifier from the address shown under “Is this the authentic verifier?”.' },
    },
  },
  unnamed: 'File without a visible name',
  checksSummary: 'See all {n} checks',
  checks: checks(['Evidence Package read safely', 'File fingerprint matches the registered one', 'Manifest structure and version', 'Manifest signature (Ed25519, key valid at that date)', 'Network (chain ID)', 'CertiChain registry contract', 'Blockchain reachable', 'Transaction receipt', 'Registration event for this certificate', 'File fingerprint anchored on-chain', 'Metadata fingerprint anchored on-chain', 'Issuer authorized at that date', 'Block finalized', 'Not revoked']),
  status: { pass: 'Passed', fail: 'Failed', pending: 'Pending', skipped: 'Skipped', unavailable: 'Unavailable' },
  download: 'Download report (JSON)',
  again: 'Verify another file',
  manual: {
    title: 'How to use it',
    steps: ['Have the Evidence Package (.zip) and the original file at hand.', 'Choose both in steps 1 and 2.', 'Press Verify. It takes a few seconds (longer for very large files).', 'Read the result. If you need it, download the report to attach it.'],
    resultsTitle: 'What each result means',
    results: {
      valid: ['Valid', 'It is the registered file and the proof is authentic.'],
      mismatch: ['Mismatch', 'The proof is authentic, but the file is a different one.'],
      invalid: ['Invalid proof', 'The package was altered or is not from CertiChain.'],
      unavailable: ['Blockchain unavailable', 'The network could not be reached. It does not mean it is fake: try again later.'],
    },
    checksTitle: 'What exactly it checks',
    checksBody: 'That your file’s SHA-256 fingerprint is the registered one; that CertiChain signed the manifest with a key valid at that date; and that the transaction exists on Polygon, in CertiChain’s contract, in a finalized block and not revoked.',
    scopeTitle: 'What it does not prove',
    scopeBody: 'The registration shows that the file existed on that date and has not changed. On its own it does not establish authorship, ownership or the truth of the contents.',
    groupTitle: 'If the registration covers a group of files',
    groupBody: 'Choose the Evidence Package and one or more files of the group: you will see the result for each one. A package downloaded from the public page of the registration does not contain the list of files: also add the File list (.txt). The registration does not show that the group is complete.',
  },
  authentic: { title: 'Is this the authentic verifier?', before: 'Compare this file’s SHA-256 fingerprint with the one published at ', link: RELEASES, after: '. If they match, it is exactly the published code.' },
  footer: { protocol: 'CertiChain-Evidence protocol v1.0', license: 'MIT license · provided as is, without warranty', source: 'Source code' },
};

const de: Messages = {
  langName: 'Deutsch',
  langLabel: 'Sprache',
  brandSub: 'Unabhängiges Prüfprogramm',
  title: 'Prüfe eine CertiChain-Registrierung, ohne jemandem vertrauen zu müssen',
  lead: 'Diese Seite arbeitet allein, auf deinem Gerät. Sie berechnet den Fingerabdruck deiner Datei, prüft die Signatur des Nachweispakets und fragt die Blockchain direkt ab. Die Server von CertiChain sind nicht beteiligt.',
  facts: ['Deine Datei verlässt dein Gerät nicht', 'Keine Installation nötig', 'Open Source (MIT-Lizenz)'],
  step1: { title: 'Wähle das Nachweispaket', help: 'Die Datei CC-….zip, die du von CertiChain heruntergeladen hast, nicht entpackt. Wenn du sie entpackt hast, um diese Seite zu öffnen, wähle trotzdem die .zip-Datei.', drop: 'Zieh die .zip-Datei hierher', or: 'oder wähle sie mit der Schaltfläche' },
  step2: { title: 'Wähle die Originaldatei', help: 'Die registrierte Datei (Foto, PDF, Video …). Sie wird hier geprüft und nirgendwohin gesendet.', drop: 'Zieh die Datei hierher', or: 'oder wähle sie mit der Schaltfläche' },
  choose: 'Datei wählen',
  change: 'Ändern',
  ready: 'bereit',
  verify: 'Prüfen',
  verifying: 'Wird geprüft …',
  hashing: 'Fingerabdruck wird berechnet … {pct} %',
  advanced: {
    summary: 'Erweiterte Optionen (Blockchain-Knoten)',
    rpcLabel: 'Polygon-RPC-Knoten (einer pro Zeile, in dieser Reihenfolge)',
    rpcHint: 'Standardmäßig werden öffentliche Polygon-Knoten abgefragt; sie können deine IP-Adresse und die abgefragte Transaktion sehen. Für mehr Privatsphäre nutze einen eigenen Knoten.',
    identityLabel: 'Erwartete Identität (JSON, optional)',
    identityPlaceholder: 'Leer lassen, um die veröffentlichte Identität von CertiChain zu verlangen (Polygon, Chain 137).',
  },
  errors: {
    identityJson: 'Die erwartete Identität ist kein gültiges JSON.',
    tooLarge: 'Das Nachweispaket ist zu groß (mehr als 70 MB): Es ist kein CertiChain-Paket.',
    failed: 'Prüfung nicht möglich: {error}',
    missing: 'Wähle zuerst das Nachweispaket: die Datei CC-….zip, nicht entpackt.',
    notPackage: 'Diese Datei ist kein Nachweispaket von CertiChain. Wähle die Datei CC-….zip genau so, wie du sie heruntergeladen hast, ohne sie zu entpacken oder neu zu packen. Ist es deine Sicherheitskopie? Das Paket liegt darin: Entpacke daraus die Datei CC-….zip.',
  },
  noFile: { title: 'Die Originaldatei fehlt noch', explain: 'Das Paket ist schon ausgewählt. Es fehlt die Datei, die du prüfen möchtest.', todo: 'Wähle die Originaldatei und klicke erneut auf Prüfen.' },
  pickFile: 'Originaldatei auswählen',
  pickFiles: 'Originaldateien auswählen',
  states: {
    VALID_MATCH: { title: 'Gültig: Die Datei stimmt überein', explain: 'Es ist genau die registrierte Datei. Die Signatur von CertiChain und der Eintrag in der Blockchain sind echt.', todo: 'Du kannst den Bericht herunterladen und als Beleg dieser Prüfung beifügen.' },
    MISMATCH: { title: 'Keine Übereinstimmung: nicht die registrierte Datei', explain: 'Die Registrierung ist echt, aber die gewählte Datei hat einen anderen Fingerabdruck. Auch wenn sie gleich aussieht, ist mindestens ein Byte anders.', todo: 'Prüfe, ob du die Originalversion gewählt hast, nicht bearbeitet, komprimiert oder umgewandelt. Das Weiterleiten von Fotos über Messenger oder erneutes Speichern eines PDFs verändert die Datei.' },
    INVALID_PROOF: { title: 'Ungültiger Nachweis', explain: 'Die Signatur, die Transaktion, das Ereignis oder das Paket selbst hat die Prüfung nicht bestanden.', todo: 'Verlass dich nicht auf dieses Paket. Bitte die Person, die es geschickt hat, es erneut aus ihrem CertiChain-Konto herunterzuladen.' },
    UNVERIFIED: { title: 'Nicht geprüft', explain: 'Es gibt nicht genug Daten für ein Ergebnis.', todo: 'Wähle das Nachweispaket (.zip) und die Originaldatei und klicke erneut auf Prüfen.' },
    BLOCKCHAIN_UNAVAILABLE: { title: 'Blockchain nicht erreichbar', explain: 'Das Netzwerk war nicht erreichbar. Das bedeutet nicht, dass die Registrierung falsch ist.', todo: 'Versuch es in ein paar Minuten erneut oder nutze einen anderen Knoten in den erweiterten Optionen.' },
    MATCH_CHAIN_NOT_REFRESHED: { title: 'Stimmt überein, aber ohne Blockchain-Abfrage', explain: 'Datei und signiertes Manifest stimmen überein, aber der Status in der Blockchain konnte nicht aktualisiert werden. Das bedeutet nicht, dass die Registrierung falsch ist.', todo: 'Prüfe erneut mit Verbindung, um den aktuellen Status in der Blockchain zu bestätigen.' },
  },
  todoTitle: 'Was du tun kannst',
  labels: { file: 'Datei', uci: 'Registrierung', registered: 'In der Blockchain gespeichert', registeredNote: 'Die Datei existierte spätestens zu diesem Zeitpunkt.', hash: 'SHA-256-Fingerabdruck', yourHash: 'Fingerabdruck deiner Datei', network: 'Netzwerk', issuer: 'Aussteller', validity: 'Angegebene Gültigkeit', accountEmail: 'E-Mail des Kontoinhabers' },
  finalized: 'endgültig',
  notFinalized: 'noch nicht endgültig',
  block: 'Block',
  issuerAuthorized: 'zu diesem Zeitpunkt berechtigt',
  validityInForce: 'gültig bis {date}',
  validityExpired: 'abgelaufen am {date}',
  validityNote: 'Die Gültigkeit hat die registrierende Person angegeben; sie ändert das Ergebnis nie.',
  emailSeal: {
    match: '{email} — stimmt mit der in der Registrierung versiegelten und signierten E-Mail überein',
    mismatch: 'Die E-Mail im Paket stimmt nicht mit dem signierten Siegel überein und wird daher nicht angezeigt.',
    not_included: 'Die Registrierung hat eine versiegelte E-Mail, aber dieses Paket wurde ohne sie heruntergeladen.',
    unverified: 'Nicht prüfbar: Die Signatur des Manifests wurde nicht verifiziert.',
    note: 'Es beweist, dass die Registrierung von einem Konto aus erfolgte, das diese E-Mail kontrollierte{date}. Es verifiziert nicht die Identität einer Person und ändert das Ergebnis nie.',
    verifiedOn: ' (E-Mail bestätigt am {date})',
  },
  group: {
    step2: { title: 'Wähle eine oder mehrere Originaldateien', help: 'Dieses Paket gehört zu einer Gruppe von {n} Dateien. Wähle die Dateien, die du prüfen möchtest: Sie werden hier geprüft und nirgendwohin gesendet.', drop: 'Zieh die Dateien hierher', or: 'oder wähle sie mit der Schaltfläche' },
    choose: 'Dateien wählen',
    selected: '{n} Dateien',
    list: { title: 'Dateiliste (.txt)', help: 'Dieses Paket enthält die Liste der Gruppe nicht. Wenn dir die registrierende Person ihre Dateiliste gegeben hat, füge sie hier hinzu.', drop: 'Zieh die Liste hierher', or: 'oder wähle sie mit der Schaltfläche' },
    content: 'Registrierter Inhalt',
    title: 'Gruppe von {n} Dateien',
    size: 'angegebene Gesamtgröße: {size}',
    hash: 'SHA-256-Fingerabdruck der Gruppe',
    registeredNote: 'Die Dateien der Gruppe existierten spätestens zu diesem Zeitpunkt.',
    listLabel: 'Dateiliste',
    listStatus: { match: 'Ergibt den registrierten Fingerabdruck', mismatch: 'Sie ergibt nicht den registrierten Fingerabdruck und wurde daher nicht verwendet. Sie ist möglicherweise unvollständig, verändert oder in einem neueren Format.', not_included: 'Nicht in diesem Paket' },
    filesTitle: 'Deine Dateien',
    file: { match: 'In der Registrierung', not_in_set: 'Nicht in der Registrierung', undetermined: 'Nicht bestätigt', unreadable: 'Nicht lesbar' },
    inList: 'In der Liste: {path}',
    filesNote: 'Der Fingerabdruck beweist den Inhalt jeder Datei. Namen und Ordner in der Liste dienen nur zur Information.',
    check: 'Die gewählten Dateien gehören zur registrierten Gruppe',
    validUnsigned: 'Deine Auswahl gehört zur registrierten Gruppe, ohne ein einziges geändertes Byte. Der Eintrag in der Blockchain ist echt. Diese Nachweisdatei trägt nicht die Signatur von CertiChain, das Nachweispaket dagegen schon.',
    noneTitle: 'Keine Übereinstimmung. Dateien in der Registrierung: {ok} von {n}',
    oneFile: { title: 'Wähle nur eine Datei', explain: 'Diese Registrierung gehört zu einer einzelnen Datei, und du hast mehrere gewählt.', todo: 'Wähle nur die Originaldatei und klicke erneut auf Prüfen.' },
    states: {
      valid: { title: 'Gültig. Dateien in der Registrierung: {ok} von {n}', explain: 'Deine Auswahl gehört zur registrierten Gruppe, ohne ein einziges geändertes Byte. Die Signatur von CertiChain und der Eintrag in der Blockchain sind echt.', todo: 'Du kannst den Bericht herunterladen und als Beleg dieser Prüfung beifügen.' },
      mismatch: { title: 'Nicht alles stimmt überein. Dateien in der Registrierung: {ok} von {n}', explain: 'Die Registrierung ist echt, aber was als „Nicht in der Registrierung“ markiert ist, gehört nicht zur Gruppe. Auch wenn es gleich aussieht, ist mindestens ein Byte anders.', todo: 'Prüfe, ob du die Originale gewählt hast, nicht bearbeitet, komprimiert oder umgewandelt. Das Weiterleiten von Fotos über Messenger verändert die Datei. Wenn du eine .zip-Datei mit den Dateien gewählt hast, entpacke sie zuerst.' },
      offline: { title: 'Stimmt überein, aber ohne Blockchain-Abfrage', explain: 'Deine Auswahl gehört zur signierten Gruppe, aber der Status in der Blockchain konnte nicht aktualisiert werden. Das bedeutet nicht, dass die Registrierung falsch ist.', todo: 'Prüfe erneut mit Verbindung, um den aktuellen Status in der Blockchain zu bestätigen.' },
      noFiles: { title: 'Wähle die Dateien aus', explain: 'Diese Registrierung gehört zu einer Gruppe von {n} Dateien.', todo: 'Das Paket ist schon ausgewählt. Wähle eine oder mehrere der Originaldateien und klicke erneut auf Prüfen.' },
      listNeeded: { title: 'Nicht bestätigt. Dateien in der Registrierung: {ok} von {n}', explain: 'Es fehlt eine gültige Dateiliste. Daher lässt sich nicht feststellen, ob das als „Nicht bestätigt“ Markierte zur Gruppe gehört. Das heißt nicht, dass es nicht dazugehört.', todo: 'Bitte die Person, die die Gruppe registriert hat, um ihr Nachweispaket oder ihre Dateiliste (.txt). Das Paket von der öffentlichen Seite enthält die Liste nicht.' },
      unreadable: { title: 'Nicht bestätigt. Dateien in der Registrierung: {ok} von {n}', explain: 'Einige Dateien konnten nicht gelesen werden. Vielleicht liegen sie nur in der Cloud, oder du hast einen Ordner gewählt.', todo: 'Lade sie auf dein Gerät herunter und wähle sie erneut.' },
      unsupported: { title: 'Nicht bestätigt', explain: 'Diese Registrierung verwendet ein Gruppenformat, das neuer ist als dieses Prüfprogramm.', todo: 'Lade die neueste Version des Prüfprogramms herunter. Die Adresse steht unter „Ist das das echte Prüfprogramm?“.' },
    },
  },
  unnamed: 'Datei ohne sichtbaren Namen',
  checksSummary: 'Alle {n} Prüfungen ansehen',
  checks: checks(['Nachweispaket sicher gelesen', 'Fingerabdruck der Datei stimmt mit dem registrierten überein', 'Aufbau und Version des Manifests', 'Signatur des Manifests (Ed25519, damals gültiger Schlüssel)', 'Netzwerk (Chain-ID)', 'Registrierungsvertrag von CertiChain', 'Blockchain erreichbar', 'Transaktionsbeleg', 'Registrierungsereignis dieses Zertifikats', 'Fingerabdruck der Datei in der Blockchain verankert', 'Fingerabdruck der Metadaten in der Blockchain verankert', 'Aussteller zu diesem Zeitpunkt berechtigt', 'Block endgültig', 'Nicht widerrufen']),
  status: { pass: 'Bestanden', fail: 'Fehlgeschlagen', pending: 'Ausstehend', skipped: 'Übersprungen', unavailable: 'Nicht verfügbar' },
  download: 'Bericht herunterladen (JSON)',
  again: 'Andere Datei prüfen',
  manual: {
    title: 'So funktioniert es',
    steps: ['Halte das Nachweispaket (.zip) und die Originaldatei bereit.', 'Wähle beide in Schritt 1 und 2.', 'Klicke auf Prüfen. Es dauert ein paar Sekunden (bei sehr großen Dateien länger).', 'Lies das Ergebnis. Bei Bedarf lädst du den Bericht herunter, um ihn beizufügen.'],
    resultsTitle: 'Was die Ergebnisse bedeuten',
    results: {
      valid: ['Gültig', 'Es ist die registrierte Datei und der Nachweis ist echt.'],
      mismatch: ['Keine Übereinstimmung', 'Der Nachweis ist echt, aber die Datei ist eine andere.'],
      invalid: ['Ungültiger Nachweis', 'Das Paket wurde verändert oder stammt nicht von CertiChain.'],
      unavailable: ['Blockchain nicht erreichbar', 'Das Netzwerk war nicht erreichbar. Das heißt nicht, dass es falsch ist: Versuch es später erneut.'],
    },
    checksTitle: 'Was genau geprüft wird',
    checksBody: 'Dass der SHA-256-Fingerabdruck deiner Datei der registrierte ist; dass CertiChain das Manifest mit einem damals gültigen Schlüssel signiert hat; und dass die Transaktion auf Polygon existiert, im Vertrag von CertiChain, in einem endgültigen Block und nicht widerrufen.',
    scopeTitle: 'Was es nicht beweist',
    scopeBody: 'Die Registrierung zeigt, dass die Datei zu diesem Zeitpunkt existierte und sich nicht verändert hat. Allein belegt sie weder Urheberschaft noch Eigentum oder die Richtigkeit des Inhalts.',
    groupTitle: 'Wenn die Registrierung zu einer Gruppe von Dateien gehört',
    groupBody: 'Wähle das Nachweispaket und eine oder mehrere Dateien der Gruppe: Du siehst das Ergebnis für jede Datei. Ein von der öffentlichen Seite der Registrierung heruntergeladenes Paket enthält die Dateiliste nicht: Füge dann auch die Dateiliste (.txt) hinzu. Die Registrierung beweist nicht, dass die Gruppe vollständig ist.',
  },
  authentic: { title: 'Ist das das echte Prüfprogramm?', before: 'Vergleiche den SHA-256-Fingerabdruck dieser Datei mit dem auf ', link: RELEASES, after: ' veröffentlichten. Stimmen sie überein, ist es genau der veröffentlichte Code.' },
  footer: { protocol: 'Protokoll CertiChain-Evidence v1.0', license: 'MIT-Lizenz · wird ohne Gewähr bereitgestellt', source: 'Quellcode' },
};

const fr: Messages = {
  langName: 'Français',
  langLabel: 'Langue',
  brandSub: 'Vérificateur indépendant',
  title: 'Vérifiez un enregistrement CertiChain sans dépendre de personne',
  lead: 'Cette page fonctionne seule, sur votre appareil. Elle calcule l’empreinte de votre fichier, contrôle la signature du dossier de preuve et interroge directement la blockchain. Les serveurs de CertiChain n’interviennent pas.',
  facts: ['Votre fichier ne quitte pas votre appareil', 'Rien à installer', 'Open source (licence MIT)'],
  step1: { title: 'Choisissez le dossier de preuve', help: 'Le fichier CC-….zip que vous avez téléchargé sur CertiChain, sans l’extraire. Si vous l’avez extrait pour ouvrir cette page, choisissez quand même le .zip.', drop: 'Déposez le .zip ici', or: 'ou choisissez-le avec le bouton' },
  step2: { title: 'Choisissez le fichier original', help: 'Le fichier enregistré (photo, PDF, vidéo…). Il est analysé ici même et n’est jamais envoyé nulle part.', drop: 'Déposez le fichier ici', or: 'ou choisissez-le avec le bouton' },
  choose: 'Choisir un fichier',
  change: 'Changer',
  ready: 'prêt',
  verify: 'Vérifier',
  verifying: 'Vérification…',
  hashing: `Calcul de l’empreinte… {pct}${NB}%`,
  advanced: {
    summary: 'Options avancées (nœuds de la blockchain)',
    rpcLabel: 'Nœuds RPC Polygon (un par ligne, essayés dans l’ordre)',
    rpcHint: 'Par défaut, des nœuds publics Polygon sont interrogés ; ils peuvent voir votre adresse IP et la transaction consultée. Pour plus de confidentialité, utilisez votre propre nœud.'.replace(' ;', `${NB};`),
    identityLabel: 'Identité attendue (JSON, facultatif)',
    identityPlaceholder: 'Laissez vide pour exiger l’identité publiée de CertiChain (Polygon, chaîne 137).',
  },
  errors: {
    identityJson: 'L’identité attendue n’est pas un JSON valide.',
    tooLarge: `Le dossier de preuve est trop volumineux (plus de 70${NB}Mo)${NB}: ce n’est pas un dossier CertiChain.`,
    failed: `Vérification impossible${NB}: {error}`,
    missing: 'Choisissez d’abord le dossier de preuve : le fichier CC-….zip, sans l’extraire.',
    notPackage: 'Ce fichier n’est pas un dossier de preuve de CertiChain. Choisissez le fichier CC-….zip tel que vous l’avez téléchargé, sans l’extraire ni le compresser à nouveau. Est-ce votre Copie de sécurité ? Le dossier se trouve à l’intérieur : extrayez-en le fichier CC-….zip.',
  },
  noFile: { title: 'Il manque le fichier original', explain: 'Le dossier est déjà choisi. Il manque le fichier que vous voulez vérifier.', todo: 'Choisissez le fichier original, puis cliquez à nouveau sur Vérifier.' },
  pickFile: 'Choisir le fichier original',
  pickFiles: 'Choisir les fichiers originaux',
  states: {
    VALID_MATCH: { title: `Valide${NB}: le fichier correspond`, explain: 'C’est exactement le fichier enregistré. La signature de CertiChain et l’enregistrement sur la blockchain sont authentiques.', todo: 'Vous pouvez télécharger le rapport et le joindre comme trace de cette vérification.' },
    MISMATCH: { title: `Pas de correspondance${NB}: ce n’est pas le fichier enregistré`, explain: 'L’enregistrement est authentique, mais le fichier choisi a une autre empreinte. Même s’il paraît identique, au moins un octet diffère.', todo: 'Vérifiez que vous avez choisi la version originale, sans modification, compression ni conversion. Transférer des photos par messagerie ou réenregistrer un PDF modifie le fichier.' },
    INVALID_PROOF: { title: 'Preuve non valide', explain: 'La signature, la transaction, l’événement ou le dossier lui-même n’a pas passé la validation.', todo: 'Ne vous fiez pas à ce dossier. Demandez à la personne qui vous l’a envoyé de le télécharger à nouveau depuis son compte CertiChain.' },
    UNVERIFIED: { title: 'Non vérifié', explain: 'Les données sont insuffisantes pour conclure.', todo: 'Choisissez le dossier de preuve (.zip) et le fichier original, puis cliquez à nouveau sur Vérifier.' },
    BLOCKCHAIN_UNAVAILABLE: { title: 'Blockchain indisponible', explain: 'Le réseau n’a pas pu être joint. Cela ne signifie pas que l’enregistrement est faux.', todo: 'Réessayez dans quelques minutes, ou utilisez un autre nœud dans les options avancées.' },
    MATCH_CHAIN_NOT_REFRESHED: { title: 'Correspond, sans interroger la blockchain', explain: 'Le fichier et le manifeste signé correspondent, mais l’état sur la blockchain n’a pas pu être actualisé. Cela ne signifie pas que l’enregistrement est faux.', todo: 'Vérifiez à nouveau avec une connexion pour confirmer l’état actuel sur la blockchain.' },
  },
  todoTitle: 'Ce que vous pouvez faire',
  labels: { file: 'Fichier', uci: 'Enregistrement', registered: 'Enregistré sur la blockchain', registeredNote: 'Le fichier existait au plus tard à cette date.', hash: 'Empreinte SHA-256', yourHash: 'Empreinte de votre fichier', network: 'Réseau', issuer: 'Émetteur', validity: 'Validité déclarée', accountEmail: 'E-mail du titulaire' },
  finalized: 'définitif',
  notFinalized: 'pas encore définitif',
  block: 'bloc',
  issuerAuthorized: 'autorisé à cette date',
  validityInForce: 'valable jusqu’au {date}',
  validityExpired: 'expirée le {date}',
  validityNote: 'La validité a été déclarée par la personne qui a enregistré le fichier ; elle ne change jamais le résultat.'.replace(' ;', `${NB};`),
  emailSeal: {
    match: '{email} — correspond à l’e-mail scellé et signé dans l’enregistrement',
    mismatch: 'L’e-mail inclus dans le paquet ne correspond pas au sceau signé : il n’est donc pas affiché.'.replace(' :', `${NB}:`),
    not_included: 'L’enregistrement comporte un e-mail scellé, mais ce paquet a été téléchargé sans lui.',
    unverified: 'Vérification impossible : la signature du manifeste n’a pas été vérifiée.'.replace(' :', `${NB}:`),
    note: 'Cela prouve que l’enregistrement a été fait depuis un compte qui contrôlait cet e-mail{date}. Cela ne vérifie pas l’identité d’une personne et ne change jamais le résultat.',
    verifiedOn: ' (e-mail vérifié le {date})',
  },
  group: {
    step2: { title: 'Choisissez un ou plusieurs fichiers originaux', help: `Ce dossier porte sur un groupe de {n} fichiers. Choisissez ceux que vous voulez vérifier${NB}: ils sont analysés ici même et ne sont jamais envoyés nulle part.`, drop: 'Déposez les fichiers ici', or: 'ou choisissez-les avec le bouton' },
    choose: 'Choisir des fichiers',
    selected: '{n} fichiers',
    list: { title: 'Liste des fichiers (.txt)', help: 'Ce dossier ne contient pas la liste du groupe. Si la personne qui a enregistré les fichiers vous a remis sa Liste des fichiers, ajoutez-la ici.', drop: 'Déposez la liste ici', or: 'ou choisissez-la avec le bouton' },
    content: 'Contenu enregistré',
    title: 'Groupe de {n} fichiers',
    size: `taille totale déclarée${NB}: {size}`,
    hash: 'Empreinte SHA-256 du groupe',
    registeredNote: 'Les fichiers du groupe existaient au plus tard à cette date.',
    listLabel: 'Liste des fichiers',
    listStatus: { match: 'Reproduit l’empreinte enregistrée', mismatch: 'Elle ne reproduit pas l’empreinte enregistrée et n’a donc pas été utilisée. Elle est peut-être incomplète, modifiée ou dans un format plus récent.', not_included: 'Absente de ce dossier' },
    filesTitle: 'Vos fichiers',
    file: { match: 'Présent dans l’enregistrement', not_in_set: 'Absent de l’enregistrement', undetermined: 'Non confirmé', unreadable: 'Lecture impossible' },
    inList: `Dans la liste${NB}: {path}`,
    filesNote: 'L’empreinte prouve le contenu de chaque fichier. Les noms et les dossiers de la liste sont donnés à titre indicatif.',
    check: 'Les fichiers choisis font partie du groupe enregistré',
    validUnsigned: 'Votre sélection fait partie du groupe enregistré, sans un seul octet modifié. L’enregistrement sur la blockchain est authentique. Ce fichier de preuves ne porte pas la signature de CertiChain, contrairement au dossier de preuve.',
    noneTitle: `Aucune correspondance. Fichiers dans l’enregistrement${NB}: {ok} sur {n}`,
    oneFile: { title: 'Choisissez un seul fichier', explain: 'Cet enregistrement porte sur un seul fichier, et vous en avez choisi plusieurs.', todo: 'Choisissez uniquement le fichier original, puis cliquez à nouveau sur Vérifier.' },
    states: {
      valid: { title: `Valide. Fichiers dans l’enregistrement${NB}: {ok} sur {n}`, explain: 'Votre sélection fait partie du groupe enregistré, sans un seul octet modifié. La signature de CertiChain et l’enregistrement sur la blockchain sont authentiques.', todo: 'Vous pouvez télécharger le rapport et le joindre comme trace de cette vérification.' },
      mismatch: { title: `Tout ne correspond pas. Fichiers dans l’enregistrement${NB}: {ok} sur {n}`, explain: `L’enregistrement est authentique, mais ce qui est marqué «${NB}Absent de l’enregistrement${NB}» ne fait pas partie du groupe. Même si l’apparence est identique, au moins un octet diffère.`, todo: 'Vérifiez que vous avez choisi les originaux, sans modification, compression ni conversion. Transférer des photos par messagerie modifie le fichier. Si vous avez choisi un .zip contenant les fichiers, extrayez-les d’abord.' },
      offline: { title: 'Correspond, sans interroger la blockchain', explain: 'Votre sélection fait partie du groupe signé, mais l’état sur la blockchain n’a pas pu être actualisé. Cela ne signifie pas que l’enregistrement est faux.', todo: 'Vérifiez à nouveau avec une connexion pour confirmer l’état actuel sur la blockchain.' },
      noFiles: { title: 'Choisissez les fichiers à vérifier', explain: 'Cet enregistrement porte sur un groupe de {n} fichiers.', todo: 'Le dossier est déjà choisi. Choisissez un ou plusieurs des fichiers originaux, puis cliquez à nouveau sur Vérifier.' },
      listNeeded: { title: `Non confirmé. Fichiers dans l’enregistrement${NB}: {ok} sur {n}`, explain: `Il manque une Liste des fichiers valide${NB}: impossible de savoir si ce qui est marqué «${NB}Non confirmé${NB}» fait partie du groupe. Cela ne signifie pas que ce n’est pas le cas.`, todo: 'Demandez à la personne qui a enregistré le groupe son dossier de preuve ou sa Liste des fichiers (.txt). Le dossier téléchargé depuis la page publique ne contient pas la liste.' },
      unreadable: { title: `Non confirmé. Fichiers dans l’enregistrement${NB}: {ok} sur {n}`, explain: 'Certains fichiers n’ont pas pu être lus. Ils sont peut-être uniquement dans le cloud, ou vous avez choisi un dossier.', todo: 'Téléchargez-les sur votre appareil et choisissez-les à nouveau.' },
      unsupported: { title: 'Non confirmé', explain: 'Cet enregistrement utilise un format de groupe plus récent que ce vérificateur.', todo: `Téléchargez la dernière version du vérificateur à l’adresse indiquée sous «${NB}Est-ce le vérificateur authentique${NB}?${NB}».` },
    },
  },
  unnamed: 'Fichier sans nom visible',
  checksSummary: 'Voir les {n} contrôles',
  checks: checks(['Dossier de preuve lu en toute sécurité', 'L’empreinte du fichier correspond à celle enregistrée', 'Structure et version du manifeste', 'Signature du manifeste (Ed25519, clé valable à cette date)', 'Réseau (identifiant de chaîne)', 'Contrat d’enregistrement de CertiChain', 'Blockchain accessible', 'Reçu de la transaction', 'Événement d’enregistrement de ce certificat', 'Empreinte du fichier ancrée sur la blockchain', 'Empreinte des métadonnées ancrée sur la blockchain', 'Émetteur autorisé à cette date', 'Bloc définitif', 'Non révoqué']),
  status: { pass: 'Réussi', fail: 'Échoué', pending: 'En attente', skipped: 'Ignoré', unavailable: 'Indisponible' },
  download: 'Télécharger le rapport (JSON)',
  again: 'Vérifier un autre fichier',
  manual: {
    title: 'Mode d’emploi',
    steps: ['Ayez sous la main le dossier de preuve (.zip) et le fichier original.', 'Choisissez-les aux étapes 1 et 2.', 'Cliquez sur Vérifier. Cela prend quelques secondes (plus pour un très gros fichier).', 'Lisez le résultat. Si besoin, téléchargez le rapport pour le joindre.'],
    resultsTitle: 'Ce que signifie chaque résultat',
    results: {
      valid: ['Valide', 'C’est le fichier enregistré et la preuve est authentique.'],
      mismatch: ['Pas de correspondance', 'La preuve est authentique, mais le fichier est différent.'],
      invalid: ['Preuve non valide', 'Le dossier a été modifié ou ne provient pas de CertiChain.'],
      unavailable: ['Blockchain indisponible', `Le réseau n’a pas pu être joint. Cela ne signifie pas que c’est faux${NB}: réessayez plus tard.`],
    },
    checksTitle: 'Ce qui est contrôlé exactement',
    checksBody: 'Que l’empreinte SHA-256 de votre fichier est celle enregistrée ; que CertiChain a signé le manifeste avec une clé valable à cette date ; et que la transaction existe sur Polygon, dans le contrat de CertiChain, dans un bloc définitif et non révoquée.'.replace(/ ;/g, `${NB};`),
    scopeTitle: 'Ce que cela ne prouve pas',
    scopeBody: 'L’enregistrement montre que le fichier existait à cette date et qu’il n’a pas changé. À lui seul, il n’établit ni la paternité, ni la propriété, ni la véracité du contenu.',
    groupTitle: 'Si l’enregistrement porte sur un groupe de fichiers',
    groupBody: `Choisissez le dossier de preuve et un ou plusieurs fichiers du groupe${NB}: vous verrez le résultat de chacun. Un dossier téléchargé depuis la page publique de l’enregistrement ne contient pas la liste des fichiers${NB}: ajoutez aussi la Liste des fichiers (.txt). L’enregistrement ne prouve pas que le groupe est complet.`,
  },
  authentic: { title: `Est-ce le vérificateur authentique${NB}?`, before: 'Comparez l’empreinte SHA-256 de ce fichier avec celle publiée sur ', link: RELEASES, after: '. Si elles correspondent, c’est exactement le code publié.' },
  footer: { protocol: 'Protocole CertiChain-Evidence v1.0', license: 'Licence MIT · fourni tel quel, sans garantie', source: 'Code source' },
};

export const MESSAGES: Record<Lang, Messages> = { es, en, de, fr };
