// i18n invariants:
// 1. PHRASES is a single object literal — duplicate keys silently win by being last.
// 2. translatePattern() ends with a generic "<label> n/m" rule for progress counters;
//    add only the label to PHRASES instead of per-counter regexes.
const LS_LANGUAGE_KEY = 'mappingElf_language';

export const LANGUAGES = [
  { code: 'zh-TW', label: '繁中' },
  { code: 'en', label: 'EN' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'fr', label: 'FR' },
  { code: 'de', label: 'DE' },
  { code: 'es', label: 'ES' },
  { code: 'it', label: 'IT' },
];

const SUPPORTED = new Set(LANGUAGES.map(l => l.code));

const STRINGS = {
  'app.description': {
    'zh-TW': '互動式地圖應用，支援離線/線上地圖、自動GPX軌跡生成、高度剖面圖、距離統計與天氣預報。',
    en: 'Interactive mapping app for offline/online maps, GPX route generation, elevation profiles, distance stats, and weather forecasts.',
    ja: 'オフライン/オンライン地図、GPXルート作成、標高プロファイル、距離統計、天気予報に対応したインタラクティブ地図アプリ。',
    ko: '오프라인/온라인 지도, GPX 루트 생성, 고도 프로필, 거리 통계, 날씨 예보를 지원하는 인터랙티브 지도 앱입니다.',
    fr: 'Application cartographique interactive avec cartes hors ligne/en ligne, génération GPX, profil d’altitude, statistiques de distance et météo.',
    de: 'Interaktive Karten-App mit Offline-/Onlinekarten, GPX-Routenerstellung, Höhenprofil, Distanzstatistik und Wetterprognosen.',
    es: 'Aplicación cartográfica interactiva con mapas sin conexión/en línea, rutas GPX, perfil de altitud, estadísticas de distancia y previsión meteorológica.',
    it: 'App cartografica interattiva con mappe offline/online, generazione GPX, profilo altimetrico, statistiche di distanza e previsioni meteo.',
  },
  'quote.translation': {
    'zh-TW': '我愛星空至深，無懼黑夜。',
    en: '',
    ja: '星々を深く愛してきたからこそ、闇を恐れない。',
    ko: '별들을 깊이 사랑해 왔기에 어둠을 두려워하지 않는다.',
    fr: 'Nous avons trop aimé les étoiles pour craindre la nuit.',
    de: 'Wir haben die Sterne zu innig geliebt, um die Dunkelheit zu fürchten.',
    es: 'Hemos amado tanto las estrellas que no tememos la oscuridad.',
    it: 'Abbiamo amato le stelle così profondamente da non temere il buio.',
  },
};

const PHRASES = {
  'Mapping Elf — GPX 軌跡生成器': {
    en: 'Mapping Elf — GPX Route Builder',
    ja: 'Mapping Elf — GPXルート作成ツール',
    ko: 'Mapping Elf — GPX 루트 생성기',
    fr: 'Mapping Elf — Créateur de routes GPX',
    de: 'Mapping Elf — GPX-Routenplaner',
    es: 'Mapping Elf — Creador de rutas GPX',
    it: 'Mapping Elf — Generatore di percorsi GPX',
  },
  '載入地圖中...': { en: 'Loading map...', ja: '地図を読み込み中...', ko: '지도를 불러오는 중...', fr: 'Chargement de la carte...', de: 'Karte wird geladen...', es: 'Cargando mapa...', it: 'Caricamento mappa...' },
  '街道': { en: 'Streets', ja: '道路', ko: '도로', fr: 'Rues', de: 'Straßen', es: 'Calles', it: 'Strade' },
  '地形': { en: 'Topo', ja: '地形', ko: '지형', fr: 'Topo', de: 'Topo', es: 'Topo', it: 'Topo' },
  '衛星': { en: 'Satellite', ja: '衛星', ko: '위성', fr: 'Satellite', de: 'Satellit', es: 'Satélite', it: 'Satellite' },
  '街道圖': { en: 'Street map', ja: '道路地図', ko: '도로 지도', fr: 'Carte routière', de: 'Straßenkarte', es: 'Mapa de calles', it: 'Mappa stradale' },
  '地形圖': { en: 'Topographic map', ja: '地形図', ko: '지형도', fr: 'Carte topo', de: 'Topografische Karte', es: 'Mapa topográfico', it: 'Mappa topografica' },
  '衛星圖': { en: 'Satellite map', ja: '衛星地図', ko: '위성 지도', fr: 'Carte satellite', de: 'Satellitenkarte', es: 'Mapa satelital', it: 'Mappa satellitare' },
  '2D 地圖': { en: '2D map', ja: '2Dマップ', ko: '2D 지도', fr: 'Carte 2D', de: '2D-Karte', es: 'Mapa 2D', it: 'Mappa 2D' },
  '返回': { en: 'Back', ja: '戻る', ko: '뒤로', fr: 'Retour', de: 'Zurück', es: 'Volver', it: 'Indietro' },
  '返回 2D 地圖': { en: 'Back to 2D map', ja: '2Dマップに戻る', ko: '2D 지도로 돌아가기', fr: 'Retour à la carte 2D', de: 'Zurück zur 2D-Karte', es: 'Volver al mapa 2D', it: 'Torna alla mappa 2D' },
  '3D 地形': { en: '3D terrain', ja: '3D地形', ko: '3D 지형', fr: 'Terrain 3D', de: '3D-Gelände', es: 'Terreno 3D', it: 'Terreno 3D' },
  '建立 3D 地形': { en: 'Build 3D terrain', ja: '3D地形を作成', ko: '3D 지형 생성', fr: 'Créer le terrain 3D', de: '3D-Gelände erstellen', es: 'Crear terreno 3D', it: 'Crea terreno 3D' },
  '規劃路線後即可切換 3D': { en: 'Plan a route to switch to 3D', ja: 'ルートを作成すると3Dに切り替えられます', ko: '경로를 계획하면 3D로 전환할 수 있습니다', fr: 'Planifiez un itinéraire pour passer en 3D', de: 'Route planen, um zu 3D zu wechseln', es: 'Planifica una ruta para cambiar a 3D', it: 'Pianifica un percorso per passare al 3D' },
  '地景': { en: 'Scenery', ja: '景観', ko: '경관', fr: 'Paysage', de: 'Landschaft', es: 'Paisaje', it: 'Paesaggio' },
  '程序化地景（依衛星圖辨識生成植被／地質／人造物 3D 效果）': { en: 'Procedural scenery (3D vegetation, geology & man-made objects from satellite recognition)', ja: 'プロシージャル景観（衛星画像の認識に基づく植生・地質・人工物の3D生成）', ko: '절차적 경관 (위성 이미지 인식 기반 식생·지질·인공물 3D 생성)', fr: 'Paysage procédural (végétation, géologie et bâti 3D issus de l’imagerie satellite)', de: 'Prozedurale Landschaft (3D-Vegetation, Geologie & Bauwerke aus Satellitenerkennung)', es: 'Paisaje procedural (vegetación, geología y construcciones 3D desde satélite)', it: 'Paesaggio procedurale (vegetazione, geologia e manufatti 3D da riconoscimento satellitare)' },
  '此區域尚無可生成的程序化地景': { en: 'No procedural scenery available for this area yet', ja: 'このエリアで生成できるプロシージャル景観はありません', ko: '이 지역에서 생성할 수 있는 절차적 경관이 없습니다', fr: 'Aucun paysage procédural disponible pour cette zone', de: 'Für diesen Bereich ist noch keine prozedurale Landschaft verfügbar', es: 'Aún no hay paisaje procedural disponible para esta zona', it: 'Nessun paesaggio procedurale disponibile per quest’area' },
  '運鏡跟隨（播放時鏡頭自動跟拍人物）': { en: 'Follow camera (chases the hiker during playback)', ja: 'カメラ追従（再生中に人物を自動で追いかけます）', ko: '카메라 팔로우 (재생 중 인물을 자동 추적)', fr: 'Caméra suiveuse (suit le randonneur pendant la lecture)', de: 'Verfolgerkamera (folgt der Figur während der Wiedergabe)', es: 'Cámara de seguimiento (sigue al personaje durante la reproducción)', it: 'Telecamera a inseguimento (segue il personaggio durante la riproduzione)' },
  '2D / 3D 檢視切換': { en: '2D / 3D view switch', ja: '2D / 3D表示切替', ko: '2D / 3D 보기 전환', fr: 'Bascule vue 2D / 3D', de: '2D/3D-Ansicht umschalten', es: 'Cambio de vista 2D / 3D', it: 'Cambio vista 2D / 3D' },
  '匯出分享包': { en: 'Exporting share pack', ja: '共有パックを書き出し中', ko: '공유 팩 내보내는 중', fr: 'Export du pack de partage', de: 'Freigabepaket wird exportiert', es: 'Exportando paquete para compartir', it: 'Esportazione pacchetto di condivisione' },
  '匯入離線地圖包': { en: 'Importing offline map pack', ja: 'オフライン地図パックをインポート中', ko: '오프라인 지도 팩 가져오는 중', fr: 'Import du pack de cartes hors ligne', de: 'Offline-Kartenpaket wird importiert', es: 'Importando paquete de mapas sin conexión', it: 'Importazione pacchetto mappe offline' },
  '準備資料...': { en: 'Preparing data...', ja: 'データを準備中...', ko: '데이터 준비 중...', fr: 'Préparation des données...', de: 'Daten werden vorbereitet...', es: 'Preparando datos...', it: 'Preparazione dei dati...' },
  '打包中...': { en: 'Packaging...', ja: '圧縮中...', ko: '압축 중...', fr: 'Compression...', de: 'Wird verpackt...', es: 'Empaquetando...', it: 'Creazione pacchetto...' },
  '準備還原...': { en: 'Preparing restore...', ja: '復元を準備中...', ko: '복원 준비 중...', fr: 'Préparation de la restauration...', de: 'Wiederherstellung wird vorbereitet...', es: 'Preparando restauración...', it: 'Preparazione ripristino...' },
  '已有其他計算進行中，請等待完成或取消後再試': {
    en: 'Another computation is already in progress. Please wait for it to finish or cancel it first.',
    ja: '別の計算が進行中です。完了またはキャンセルしてから再試行してください。',
    ko: '다른 계산이 진행 중입니다. 완료되거나 취소된 후 다시 시도해 주세요.',
    fr: 'Un autre calcul est déjà en cours. Veuillez attendre sa fin ou l’annuler d’abord.',
    de: 'Eine andere Berechnung läuft bereits. Bitte warten Sie, bis sie abgeschlossen oder abgebrochen wurde.',
    es: 'Ya hay otro cálculo en curso. Espera a que termine o cancélalo primero.',
    it: 'È già in corso un altro calcolo. Attendi il completamento o annullalo prima.',
  },
  // ---- Progress readout: titles. Every long-running action names itself here;
  // updateRouteWeatherBusyOverlay / handleTerrainLoadState translate on the way
  // to the DOM, so these cover both the busy pill and the 3D build card. ----
  '處理中': { en: 'Working', ja: '処理中', ko: '처리 중', fr: 'Traitement', de: 'In Arbeit', es: 'Procesando', it: 'Elaborazione' },
  '正在規劃路線': { en: 'Planning the route', ja: 'ルートを計画中', ko: '경로 계획 중', fr: 'Planification de l’itinéraire', de: 'Route wird geplant', es: 'Planificando la ruta', it: 'Pianificazione del percorso' },
  '正在載入天氣資訊': { en: 'Loading weather', ja: '天気を読み込み中', ko: '날씨 불러오는 중', fr: 'Chargement de la météo', de: 'Wetter wird geladen', es: 'Cargando el tiempo', it: 'Caricamento meteo' },
  '正在計算集水區': { en: 'Computing catchments', ja: '集水域を計算中', ko: '유역 계산 중', fr: 'Calcul des bassins', de: 'Einzugsgebiete werden berechnet', es: 'Calculando cuencas', it: 'Calcolo bacini' },
  '匯出路線檔案': { en: 'Exporting route file', ja: 'ルートファイルを書き出し中', ko: '루트 파일 내보내는 중', fr: 'Export du fichier d’itinéraire', de: 'Routendatei wird exportiert', es: 'Exportando archivo de ruta', it: 'Esportazione file percorso' },
  '匯入路線檔案': { en: 'Importing route file', ja: 'ルートファイルを読み込み中', ko: '루트 파일 가져오는 중', fr: 'Import du fichier d’itinéraire', de: 'Routendatei wird importiert', es: 'Importando archivo de ruta', it: 'Importazione file percorso' },
  '讀取離線地圖包': { en: 'Reading offline map pack', ja: 'オフライン地図パックを読み込み中', ko: '오프라인 지도 팩 읽는 중', fr: 'Lecture du pack de cartes hors ligne', de: 'Offline-Kartenpaket wird gelesen', es: 'Leyendo paquete de mapas sin conexión', it: 'Lettura pacchetto mappe offline' },
  '正在取得地名': { en: 'Fetching place names', ja: '地名を取得中', ko: '지명 가져오는 중', fr: 'Récupération des lieux', de: 'Ortsnamen werden abgerufen', es: 'Obteniendo nombres de lugar', it: 'Recupero nomi dei luoghi' },
  '匯出 3D 列印模型': { en: 'Exporting 3D print model', ja: '3Dプリントモデルを書き出し中', ko: '3D 프린트 모델 내보내는 중', fr: 'Export du modèle d’impression 3D', de: '3D-Druckmodell wird exportiert', es: 'Exportando modelo de impresión 3D', it: 'Esportazione modello per stampa 3D' },
  '載入校正軌跡': { en: 'Loading calibration tracks', ja: '補正軌跡を読み込み中', ko: '보정 트랙 불러오는 중', fr: 'Chargement des traces de calibration', de: 'Kalibrier-Tracks werden geladen', es: 'Cargando tracks de calibración', it: 'Caricamento tracce di calibrazione' },
  '清除離線圖磚': { en: 'Clearing offline tiles', ja: 'オフラインタイルを削除中', ko: '오프라인 타일 삭제 중', fr: 'Suppression des tuiles hors ligne', de: 'Offline-Kacheln werden gelöscht', es: 'Borrando teselas sin conexión', it: 'Eliminazione tile offline' },
  '匯入離線底圖': { en: 'Importing offline base map', ja: 'オフライン背景地図を読み込み中', ko: '오프라인 배경 지도 가져오는 중', fr: 'Import du fond de carte hors ligne', de: 'Offline-Basiskarte wird importiert', es: 'Importando mapa base sin conexión', it: 'Importazione mappa base offline' },
  '刪除圖磚包': { en: 'Deleting tile pack', ja: 'タイルパックを削除中', ko: '타일 팩 삭제 중', fr: 'Suppression du pack de tuiles', de: 'Kachelpaket wird gelöscht', es: 'Eliminando paquete de teselas', it: 'Eliminazione pacchetto tile' },
  '正在定位': { en: 'Locating you', ja: '現在地を取得中', ko: '위치 확인 중', fr: 'Localisation en cours', de: 'Standort wird ermittelt', es: 'Localizando', it: 'Localizzazione' },
  // ---- Progress readout: detail lines ----
  '請稍候...': { en: 'Please wait...', ja: 'お待ちください...', ko: '잠시 기다려 주세요...', fr: 'Veuillez patienter...', de: 'Bitte warten...', es: 'Por favor, espera...', it: 'Attendere...' },
  '準備路線與高度資料...': { en: 'Preparing route and elevation data...', ja: 'ルートと標高データを準備中...', ko: '경로·고도 데이터 준비 중...', fr: 'Préparation de l’itinéraire et de l’altitude...', de: 'Route und Höhendaten werden vorbereitet...', es: 'Preparando ruta y altitud...', it: 'Preparazione percorso e quote...' },
  '清除舊的天氣圖示...': { en: 'Clearing old weather icons...', ja: '古い天気アイコンを消去中...', ko: '기존 날씨 아이콘 정리 중...', fr: 'Suppression des anciennes icônes météo...', de: 'Alte Wettersymbole werden entfernt...', es: 'Borrando iconos del tiempo antiguos...', it: 'Rimozione vecchie icone meteo...' },
  '取得路線與高度資料...': { en: 'Fetching route and elevation data...', ja: 'ルートと標高データを取得中...', ko: '경로·고도 데이터 가져오는 중...', fr: 'Récupération de l’itinéraire et de l’altitude...', de: 'Route und Höhendaten werden abgerufen...', es: 'Obteniendo ruta y altitud...', it: 'Recupero percorso e quote...' },
  '繪製路線與高度圖...': { en: 'Drawing route and profile...', ja: 'ルートと標高図を描画中...', ko: '경로·고도 그래프 그리는 중...', fr: 'Tracé de l’itinéraire et du profil...', de: 'Route und Profil werden gezeichnet...', es: 'Dibujando ruta y perfil...', it: 'Disegno percorso e profilo...' },
  '更新路線統計與天氣欄位...': { en: 'Updating stats and weather columns...', ja: '統計と天気列を更新中...', ko: '통계·날씨 열 업데이트 중...', fr: 'Mise à jour des stats et des colonnes météo...', de: 'Statistik und Wetterspalten werden aktualisiert...', es: 'Actualizando estadísticas y columnas del tiempo...', it: 'Aggiornamento statistiche e colonne meteo...' },
  '完成': { en: 'Done', ja: '完了', ko: '완료', fr: 'Terminé', de: 'Fertig', es: 'Listo', it: 'Completato' },
  '取得周邊地標...': { en: 'Fetching nearby landmarks...', ja: '周辺のランドマークを取得中...', ko: '주변 랜드마크 가져오는 중...', fr: 'Récupération des points d’intérêt...', de: 'Umliegende Landmarken werden abgerufen...', es: 'Obteniendo puntos cercanos...', it: 'Recupero punti di interesse...' },
  '計算集水區範圍中…': { en: 'Computing the catchment area...', ja: '集水域の範囲を計算中…', ko: '유역 범위 계산 중…', fr: 'Calcul de l’étendue du bassin…', de: 'Einzugsgebiet wird berechnet…', es: 'Calculando el área de la cuenca…', it: 'Calcolo dell’area del bacino…' },
  '載入天氣資訊…': { en: 'Loading weather...', ja: '天気を読み込み中…', ko: '날씨 불러오는 중…', fr: 'Chargement de la météo…', de: 'Wetter wird geladen…', es: 'Cargando el tiempo…', it: 'Caricamento meteo…' },
  '下載高程資料中…': { en: 'Downloading elevation data...', ja: '標高データをダウンロード中…', ko: '고도 데이터 내려받는 중…', fr: 'Téléchargement des données d’altitude…', de: 'Höhendaten werden geladen…', es: 'Descargando datos de altitud…', it: 'Download dati di quota…' },
  '產生 GPX...': { en: 'Generating GPX...', ja: 'GPXを生成中...', ko: 'GPX 생성 중...', fr: 'Génération du GPX...', de: 'GPX wird erzeugt...', es: 'Generando GPX...', it: 'Generazione GPX...' },
  '產生 KML...': { en: 'Generating KML...', ja: 'KMLを生成中...', ko: 'KML 생성 중...', fr: 'Génération du KML...', de: 'KML wird erzeugt...', es: 'Generando KML...', it: 'Generazione KML...' },
  '準備分享...': { en: 'Preparing to share...', ja: '共有を準備中...', ko: '공유 준비 중...', fr: 'Préparation du partage...', de: 'Freigabe wird vorbereitet...', es: 'Preparando para compartir...', it: 'Preparazione condivisione...' },
  '準備下載...': { en: 'Preparing download...', ja: 'ダウンロードを準備中...', ko: '다운로드 준비 중...', fr: 'Préparation du téléchargement...', de: 'Download wird vorbereitet...', es: 'Preparando la descarga...', it: 'Preparazione download...' },
  '讀取檔案...': { en: 'Reading the file...', ja: 'ファイルを読み込み中...', ko: '파일 읽는 중...', fr: 'Lecture du fichier...', de: 'Datei wird gelesen...', es: 'Leyendo el archivo...', it: 'Lettura del file...' },
  '解析軌跡資料...': { en: 'Parsing track data...', ja: '軌跡データを解析中...', ko: '트랙 데이터 분석 중...', fr: 'Analyse des données de trace...', de: 'Trackdaten werden geparst...', es: 'Analizando datos del track...', it: 'Analisi dati traccia...' },
  '套用到地圖...': { en: 'Applying to the map...', ja: '地図に適用中...', ko: '지도에 적용 중...', fr: 'Application sur la carte...', de: 'Wird auf die Karte angewendet...', es: 'Aplicando al mapa...', it: 'Applicazione alla mappa...' },
  '解壓縮檔案...': { en: 'Unzipping the file...', ja: 'ファイルを解凍中...', ko: '파일 압축 해제 중...', fr: 'Décompression du fichier...', de: 'Datei wird entpackt...', es: 'Descomprimiendo el archivo...', it: 'Decompressione del file...' },
  '等待 GPS 訊號...': { en: 'Waiting for a GPS fix...', ja: 'GPS信号を待っています...', ko: 'GPS 신호 대기 중...', fr: 'Attente du signal GPS...', de: 'Warten auf GPS-Signal...', es: 'Esperando señal GPS...', it: 'In attesa del segnale GPS...' },
  '刪除圖磚快取...': { en: 'Deleting the tile cache...', ja: 'タイルキャッシュを削除中...', ko: '타일 캐시 삭제 중...', fr: 'Suppression du cache de tuiles...', de: 'Kachel-Cache wird gelöscht...', es: 'Borrando la caché de teselas...', it: 'Eliminazione cache tile...' },
  '註冊底圖來源...': { en: 'Registering the base map...', ja: '背景地図を登録中...', ko: '배경 지도 등록 중...', fr: 'Enregistrement du fond de carte...', de: 'Basiskarte wird registriert...', es: 'Registrando el mapa base...', it: 'Registrazione mappa base...' },
  // ---- Progress readout: counter labels. These appear as "<label> 3/12";
  // translatePattern translates the label and re-attaches the count, so each
  // one needs an entry here and nothing more. ----
  '載入集水區域': { en: 'Loading catchments', ja: '集水域を読み込み', ko: '유역 불러오기', fr: 'Chargement des bassins', de: 'Einzugsgebiete laden', es: 'Cargando cuencas', it: 'Caricamento bacini' },
  '重試載入集水區域': { en: 'Retrying catchments', ja: '集水域を再試行', ko: '유역 재시도', fr: 'Nouvelle tentative bassins', de: 'Einzugsgebiete erneut', es: 'Reintentando cuencas', it: 'Nuovo tentativo bacini' },
  '載入水文資訊': { en: 'Loading hydrology', ja: '水文情報を読み込み', ko: '수문 정보 불러오기', fr: 'Chargement hydrologie', de: 'Hydrologie laden', es: 'Cargando hidrología', it: 'Caricamento idrologia' },
  '重試載入水文資訊': { en: 'Retrying hydrology', ja: '水文情報を再試行', ko: '수문 정보 재시도', fr: 'Nouvelle tentative hydrologie', de: 'Hydrologie erneut', es: 'Reintentando hidrología', it: 'Nuovo tentativo idrologia' },
  '計算集水區': { en: 'Computing catchments', ja: '集水域を計算', ko: '유역 계산', fr: 'Calcul des bassins', de: 'Einzugsgebiete berechnen', es: 'Calculando cuencas', it: 'Calcolo bacini' },
  '準備天氣欄位': { en: 'Preparing weather columns', ja: '天気列を準備', ko: '날씨 열 준비', fr: 'Préparation des colonnes météo', de: 'Wetterspalten vorbereiten', es: 'Preparando columnas del tiempo', it: 'Preparazione colonne meteo' },
  '網頁開啟時載入天氣資訊': { en: 'Loading weather on startup', ja: '起動時に天気を読み込み', ko: '시작 시 날씨 불러오기', fr: 'Chargement météo au démarrage', de: 'Wetter beim Start laden', es: 'Cargando el tiempo al inicio', it: 'Caricamento meteo all’avvio' },
  '重試載入天氣資訊': { en: 'Retrying weather', ja: '天気を再試行', ko: '날씨 재시도', fr: 'Nouvelle tentative météo', de: 'Wetter erneut', es: 'Reintentando el tiempo', it: 'Nuovo tentativo meteo' },
  '取得地名': { en: 'Fetching place names', ja: '地名を取得', ko: '지명 가져오기', fr: 'Récupération des lieux', de: 'Ortsnamen abrufen', es: 'Obteniendo nombres', it: 'Recupero nomi' },
  '讀取軌跡': { en: 'Reading tracks', ja: '軌跡を読み込み', ko: '트랙 읽기', fr: 'Lecture des traces', de: 'Tracks lesen', es: 'Leyendo tracks', it: 'Lettura tracce' },
  '還原中...': { en: 'Restoring...', ja: '復元中...', ko: '복원 중...', fr: 'Restauration...', de: 'Wird wiederhergestellt...', es: 'Restaurando...', it: 'Ripristino...' },
  '全部回到預設': { en: 'Reset all defaults', ja: 'すべて既定値に戻す', ko: '모두 기본값으로 재설정', fr: 'Réinitialiser tous les réglages', de: 'Alles zurücksetzen', es: 'Restablecer todo', it: 'Ripristina tutto' },
  '匯入路線（GPX / KML）': { en: 'Import route (GPX / KML)', ja: 'ルートをインポート（GPX / KML）', ko: '루트 가져오기 (GPX / KML)', fr: 'Importer un itinéraire (GPX / KML)', de: 'Route importieren (GPX / KML)', es: 'Importar ruta (GPX / KML)', it: 'Importa percorso (GPX / KML)' },
  '匯出路線': { en: 'Export route', ja: 'ルートを書き出す', ko: '루트 내보내기', fr: 'Exporter l’itinéraire', de: 'Route exportieren', es: 'Exportar ruta', it: 'Esporta percorso' },
  '檔案管理': { en: 'File management', ja: 'ファイル管理', ko: '파일 관리', fr: 'Gestion des fichiers', de: 'Dateiverwaltung', es: 'Gestión de archivos', it: 'Gestione file' },
  '匯入': { en: 'Import', ja: 'インポート', ko: '가져오기', fr: 'Importer', de: 'Importieren', es: 'Importar', it: 'Importa' },
  '重置': { en: 'Reset', ja: 'リセット', ko: '재설정', fr: 'Réinitialiser', de: 'Zurücksetzen', es: 'Restablecer', it: 'Ripristina' },
  '切換深淺色': { en: 'Toggle theme', ja: 'テーマ切替', ko: '테마 전환', fr: 'Changer de thème', de: 'Design wechseln', es: 'Cambiar tema', it: 'Cambia tema' },
  '切換左右手介面': { en: 'Switch left/right-handed layout', ja: '利き手レイアウト切替', ko: '왼손/오른손 UI 전환', fr: 'Changer la disposition gaucher/droitier', de: 'Links-/Rechtshänder-Layout wechseln', es: 'Cambiar diseño zurdo/diestro', it: 'Cambia layout mancino/destrorso' },
  '右手版': { en: 'Right-handed', ja: '右手モード', ko: '오른손 모드', fr: 'Mode droitier', de: 'Rechtshänder', es: 'Diestro', it: 'Destrorso' },
  '左手版': { en: 'Left-handed', ja: '左手モード', ko: '왼손 모드', fr: 'Mode gaucher', de: 'Linkshänder', es: 'Zurdo', it: 'Mancino' },
  '設置面板': { en: 'Settings panel', ja: '設定パネル', ko: '설정 패널', fr: 'Panneau de réglages', de: 'Einstellungsbereich', es: 'Panel de ajustes', it: 'Pannello impostazioni' },
  '回到軌跡': { en: 'Fit to route', ja: 'ルート全体へ', ko: '루트에 맞추기', fr: 'Recentrer sur l’itinéraire', de: 'Route einpassen', es: 'Ajustar a la ruta', it: 'Adatta al percorso' },
  '回到當前位置': { en: 'Go to current location', ja: '現在地へ', ko: '현재 위치로', fr: 'Aller à la position actuelle', de: 'Zum aktuellen Standort', es: 'Ir a ubicación actual', it: 'Vai alla posizione attuale' },
  '新增路線後顯示高度剖面': { en: 'Add a route to show the elevation profile', ja: 'ルートを追加すると標高プロファイルを表示します', ko: '루트를 추가하면 고도 프로필이 표시됩니다', fr: 'Ajoutez un itinéraire pour afficher le profil d’altitude', de: 'Route hinzufügen, um das Höhenprofil zu sehen', es: 'Añade una ruta para ver el perfil de altitud', it: 'Aggiungi un percorso per vedere il profilo altimetrico' },
  '完成規劃路線後點擊「取得天氣」': { en: 'After planning a route, tap “Get weather”', ja: 'ルート作成後に「天気を取得」を押してください', ko: '루트 계획 후 “날씨 가져오기”를 누르세요', fr: 'Après avoir planifié l’itinéraire, touchez « Obtenir la météo »', de: 'Nach der Routenplanung „Wetter abrufen“ wählen', es: 'Tras planificar la ruta, toca “Obtener tiempo”', it: 'Dopo aver pianificato il percorso, tocca “Ottieni meteo”' },
  '完成規劃路線後點擊「更新天氣」': { en: 'After planning a route, tap “Update weather”', ja: 'ルート作成後に「天気を更新」を押してください', ko: '루트 계획 후 “날씨 업데이트”를 누르세요', fr: 'Après avoir planifié l’itinéraire, touchez « Mettre à jour la météo »', de: 'Nach der Routenplanung „Wetter aktualisieren“ wählen', es: 'Tras planificar la ruta, toca “Actualizar tiempo”', it: 'Dopo aver pianificato il percorso, tocca “Aggiorna meteo”' },
  '關鍵字搜索': { en: 'Keyword search', ja: 'キーワード検索', ko: '키워드 검색', fr: 'Recherche par mot-clé', de: 'Stichwortsuche', es: 'Búsqueda por palabra clave', it: 'Ricerca per parola chiave' },
  '輸入地名、座標...': { en: 'Enter place name or coordinates...', ja: '地名または座標を入力...', ko: '장소명 또는 좌표 입력...', fr: 'Saisir un lieu ou des coordonnées...', de: 'Ort oder Koordinaten eingeben...', es: 'Introduce lugar o coordenadas...', it: 'Inserisci luogo o coordinate...' },
  '搜尋': { en: 'Search', ja: '検索', ko: '검색', fr: 'Rechercher', de: 'Suchen', es: 'Buscar', it: 'Cerca' },
  '在 Google Maps 搜尋關鍵字': { en: 'Search keyword in Google Maps', ja: 'Google Mapsで検索', ko: 'Google Maps에서 검색', fr: 'Rechercher dans Google Maps', de: 'In Google Maps suchen', es: 'Buscar en Google Maps', it: 'Cerca in Google Maps' },
  '復原 (Ctrl+Z)': { en: 'Undo (Ctrl+Z)', ja: '元に戻す (Ctrl+Z)', ko: '실행 취소 (Ctrl+Z)', fr: 'Annuler (Ctrl+Z)', de: 'Rückgängig (Ctrl+Z)', es: 'Deshacer (Ctrl+Z)', it: 'Annulla (Ctrl+Z)' },
  '取消復原 (Ctrl+Shift+Z)': { en: 'Redo (Ctrl+Shift+Z)', ja: 'やり直す (Ctrl+Shift+Z)', ko: '다시 실행 (Ctrl+Shift+Z)', fr: 'Rétablir (Ctrl+Shift+Z)', de: 'Wiederholen (Ctrl+Shift+Z)', es: 'Rehacer (Ctrl+Shift+Z)', it: 'Ripeti (Ctrl+Shift+Z)' },
  '復原': { en: 'undo', ja: '元に戻す', ko: '실행 취소', fr: 'annuler', de: 'rückgängig', es: 'deshacer', it: 'annulla' },
  '重新規劃路線': { en: 'Replan route', ja: 'ルートを再計算', ko: '루트 다시 계획', fr: 'Replanifier l’itinéraire', de: 'Route neu planen', es: 'Replanificar ruta', it: 'Ricalcola percorso' },
  '航點反向排序後重新規劃': { en: 'Reverse waypoints and replan', ja: 'ウェイポイントを逆順にして再計算', ko: '웨이포인트 역순 후 다시 계획', fr: 'Inverser les waypoints et replanifier', de: 'Wegpunkte umkehren und neu planen', es: 'Invertir waypoints y replanificar', it: 'Inverti waypoint e ricalcola' },
  '加入我的最愛': { en: 'Add to favorites', ja: 'お気に入りに追加', ko: '즐겨찾기에 추가', fr: 'Ajouter aux favoris', de: 'Zu Favoriten hinzufügen', es: 'Añadir a favoritos', it: 'Aggiungi ai preferiti' },
  '打開我的最愛清單': { en: 'Open favorites', ja: 'お気に入りを開く', ko: '즐겨찾기 열기', fr: 'Ouvrir les favoris', de: 'Favoriten öffnen', es: 'Abrir favoritos', it: 'Apri preferiti' },
  '清除路線': { en: 'Clear route', ja: 'ルートを消去', ko: '루트 지우기', fr: 'Effacer l’itinéraire', de: 'Route löschen', es: 'Borrar ruta', it: 'Cancella percorso' },
  '路線規劃': { en: 'Route planning', ja: 'ルート計画', ko: '루트 계획', fr: 'Planification d’itinéraire', de: 'Routenplanung', es: 'Planificación de ruta', it: 'Pianificazione percorso' },
  '路線規劃中': { en: 'Planning route', ja: 'ルート計画中', ko: '경로 계획 중', fr: 'Planification de l’itinéraire', de: 'Route wird geplant', es: 'Planificando ruta', it: 'Pianificazione percorso' },
  '在地圖上點擊以新增航點': { en: 'Click the map to add waypoints', ja: '地図をクリックしてウェイポイントを追加', ko: '지도에서 클릭해 웨이포인트 추가', fr: 'Cliquez sur la carte pour ajouter des waypoints', de: 'Klicken Sie auf die Karte, um Wegpunkte hinzuzufügen', es: 'Haz clic en el mapa para añadir waypoints', it: 'Fai clic sulla mappa per aggiungere waypoint' },
  '點擊地圖任意位置開始規劃路線': { en: 'Click anywhere on the map to start planning', ja: '地図上をクリックして計画を開始', ko: '지도 아무 곳이나 클릭해 계획 시작', fr: 'Cliquez sur la carte pour commencer', de: 'Klicken Sie auf die Karte, um zu planen', es: 'Haz clic en el mapa para empezar', it: 'Fai clic sulla mappa per iniziare' },
  '單程': { en: 'One-way', ja: '片道', ko: '편도', fr: 'Aller simple', de: 'Einfach', es: 'Solo ida', it: 'Solo andata' },
  '來回': { en: 'Out & back', ja: '往復', ko: '왕복', fr: 'Aller-retour', de: 'Hin und zurück', es: 'Ida y vuelta', it: 'Andata e ritorno' },
  'O繞': { en: 'Loop', ja: '周回', ko: '순환', fr: 'Boucle', de: 'Rundtour', es: 'Circular', it: 'Anello' },
  '步行': { en: 'Walking', ja: '徒歩', ko: '걷기', fr: 'Marche', de: 'Gehen', es: 'Caminar', it: 'Camminata' },
  '山徑': { en: 'Trail', ja: '登山道', ko: '산길', fr: 'Sentier', de: 'Wanderweg', es: 'Sendero', it: 'Sentiero' },
  '健行': { en: 'Hiking', ja: 'ハイキング', ko: '하이킹', fr: 'Randonnée', de: 'Wandern', es: 'Senderismo', it: 'Escursionismo' },
  '越野跑': { en: 'Trail run', ja: 'トレイルラン', ko: '트레일 러닝', fr: 'Trail', de: 'Trailrunning', es: 'Trail running', it: 'Trail running' },
  '跑步': { en: 'Running', ja: 'ランニング', ko: '러닝', fr: 'Course', de: 'Laufen', es: 'Correr', it: 'Corsa' },
  '單車': { en: 'Cycling', ja: '自転車', ko: '자전거', fr: 'Vélo', de: 'Radfahren', es: 'Bicicleta', it: 'Bicicletta' },
  '機車': { en: 'Motorcycle', ja: 'バイク', ko: '오토바이', fr: 'Moto', de: 'Motorrad', es: 'Motocicleta', it: 'Moto' },
  '汽車': { en: 'Car', ja: '自動車', ko: '자동차', fr: 'Voiture', de: 'Auto', es: 'Coche', it: 'Auto' },
  '移動方式': { en: 'Travel mode', ja: '移動手段', ko: '이동 방식', fr: 'Mode de déplacement', de: 'Fortbewegungsart', es: 'Medio de transporte', it: 'Modalità di viaggio' },
  '前進方向': { en: 'Direction', ja: '進行方向', ko: '진행 방향', fr: 'Sens de parcours', de: 'Richtung', es: 'Sentido', it: 'Direzione' },
  '不限': { en: 'Any', ja: '指定なし', ko: '제한 없음', fr: 'Indifférent', de: 'Beliebig', es: 'Cualquiera', it: 'Qualsiasi' },
  '順': { en: 'CW', ja: '時計回り', ko: '시계 방향', fr: 'Sens horaire', de: 'Im Uhrzeigersinn', es: 'Sentido horario', it: 'Senso orario' },
  '逆': { en: 'CCW', ja: '反時計回り', ko: '반시계 방향', fr: 'Sens anti-horaire', de: 'Gegen den Uhrzeigersinn', es: 'Sentido antihorario', it: 'Senso antiorario' },
  '自行車': { en: 'Cycling', ja: '自転車', ko: '자전거', fr: 'Vélo', de: 'Radfahren', es: 'Ciclismo', it: 'Bici' },
  '駕車': { en: 'Driving', ja: '車', ko: '운전', fr: 'Voiture', de: 'Auto', es: 'Conducir', it: 'Auto' },
  '速限偏移': { en: 'Speed limit offset', ja: '制限速度オフセット', ko: '속도 제한 오프셋', fr: 'Décalage limite vitesse', de: 'Tempolimit-Abweichung', es: 'Desplazamiento límite velocidad', it: 'Offset limite di velocità' },
  '考量 OSM 速限': { en: 'Using OSM speed limits', ja: 'OSM制限速度を考慮', ko: 'OSM 속도 제한 고려', fr: 'Prend en compte les limitations OSM', de: 'Berücksichtigt OSM-Tempolimits', es: 'Considera límites de velocidad OSM', it: 'Considera i limiti di velocità OSM' },
  '配速參數': { en: 'Pace parameters', ja: 'ペース設定', ko: '페이스 설정', fr: 'Paramètres d’allure', de: 'Tempo-Parameter', es: 'Parámetros de ritmo', it: 'Parametri di passo' },
  '重置配速': { en: 'Reset pace', ja: 'ペースをリセット', ko: '페이스 재설정', fr: 'Réinitialiser l’allure', de: 'Tempo zurücksetzen', es: 'Restablecer ritmo', it: 'Reimposta passo' },
  '平地配速': { en: 'Flat pace', ja: '平地ペース', ko: '평지 페이스', fr: 'Allure sur plat', de: 'Tempo in der Ebene', es: 'Ritmo en llano', it: 'Passo in piano' },
  '上河': { en: 'Shanghe', ja: 'Shanghe', ko: 'Shanghe', fr: 'Shanghe', de: 'Shanghe', es: 'Shanghe', it: 'Shanghe' },
  '疲勞程度': { en: 'Fatigue level', ja: '疲労度', ko: '피로도', fr: 'Niveau de fatigue', de: 'Ermüdung', es: 'Nivel de fatiga', it: 'Livello di fatica' },
  '無疲勞': { en: 'No fatigue', ja: '疲労なし', ko: '피로 없음', fr: 'Aucune fatigue', de: 'Keine Ermüdung', es: 'Sin fatiga', it: 'Nessuna fatica' },
  '非耐力': { en: 'Casual', ja: '軽め', ko: '가벼움', fr: 'Occasionnel', de: 'Locker', es: 'Ocasional', it: 'Occasionale' },
  '一般': { en: 'General', ja: '標準', ko: '일반', fr: 'Général', de: 'Normal', es: 'General', it: 'Generale' },
  '專項': { en: 'Trained', ja: '鍛錬あり', ko: '훈련됨', fr: 'Entraîné', de: 'Trainiert', es: 'Entrenado', it: 'Allenato' },
  '按段重算': { en: 'Recalculate by segment', ja: '区間ごとに再計算', ko: '구간별 재계산', fr: 'Recalculer par segment', de: 'Nach Abschnitt neu berechnen', es: 'Recalcular por tramo', it: 'Ricalcola per segmento' },
  '配速時間': { en: 'Pace times', ja: 'ペース時刻', ko: '페이스 시간', fr: 'Horaires d’allure', de: 'Tempozeiten', es: 'Tiempos de ritmo', it: 'Tempi di passo' },
  '體重': { en: 'Body weight', ja: '体重', ko: '체중', fr: 'Poids', de: 'Körpergewicht', es: 'Peso corporal', it: 'Peso corporeo' },
  '負重': { en: 'Pack weight', ja: '荷重', ko: '배낭 무게', fr: 'Poids du sac', de: 'Rucksackgewicht', es: 'Peso de mochila', it: 'Peso zaino' },
  '休息間隔': { en: 'Rest interval', ja: '休憩間隔', ko: '휴식 간격', fr: 'Intervalle de pause', de: 'Pausenintervall', es: 'Intervalo de descanso', it: 'Intervallo pause' },
  '休息時長': { en: 'Rest duration', ja: '休憩時間', ko: '휴식 시간', fr: 'Durée de pause', de: 'Pausendauer', es: 'Duración del descanso', it: 'Durata pausa' },
  '小時': { en: 'hours', ja: '時間', ko: '시간', fr: 'h', de: 'Std.', es: 'h', it: 'h' },
  '分': { en: 'min', ja: '分', ko: '분', fr: 'min', de: 'Min.', es: 'min', it: 'min' },
  '天': { en: 'd', ja: '日', ko: '일', fr: 'j', de: 'Tg.', es: 'd', it: 'g' },
  '公式摘要': { en: 'Formula summary', ja: '計算式の概要', ko: '공식 요약', fr: 'Résumé de la formule', de: 'Formelübersicht', es: 'Resumen de fórmula', it: 'Riepilogo formula' },
  '個人配速校正': { en: 'Personal pace calibration', ja: '個人ペース補正', ko: '개인 페이스 보정', fr: 'Calibration personnelle', de: 'Persönliche Tempo-Kalibrierung', es: 'Calibración personal', it: 'Calibrazione personale' },
  '啟用個人校正': { en: 'Enable personal calibration', ja: '個人補正を有効化', ko: '개인 보정 사용', fr: 'Activer la calibration', de: 'Kalibrierung aktivieren', es: 'Activar calibración', it: 'Attiva calibrazione' },
  '載入軌跡': { en: 'Load tracks', ja: '軌跡を読み込む', ko: '트랙 불러오기', fr: 'Charger des traces', de: 'Tracks laden', es: 'Cargar tracks', it: 'Carica tracce' },
  '計算校正': { en: 'Calculate calibration', ja: '補正を計算', ko: '보정 계산', fr: 'Calculer', de: 'Kalibrierung berechnen', es: 'Calcular', it: 'Calcola' },
  '清除': { en: 'Clear', ja: 'クリア', ko: '지우기', fr: 'Effacer', de: 'Löschen', es: 'Borrar', it: 'Cancella' },
  '預估': { en: 'Estimated', ja: '予想', ko: '예상', fr: 'Estimé', de: 'Geschätzt', es: 'Estimado', it: 'Stimato' },
  '實際': { en: 'Actual', ja: '実績', ko: '실제', fr: 'Réel', de: 'Tatsächlich', es: 'Real', it: 'Effettivo' },
  '移除': { en: 'Remove', ja: '削除', ko: '제거', fr: 'Retirer', de: 'Entfernen', es: 'Quitar', it: 'Rimuovi' },
  '尚未載入校正軌跡': { en: 'No calibration tracks loaded', ja: '補正軌跡は未読み込みです', ko: '불러온 보정 트랙이 없습니다', fr: 'Aucune trace de calibration chargée', de: 'Keine Kalibrier-Tracks geladen', es: 'No hay tracks de calibración cargados', it: 'Nessuna traccia di calibrazione caricata' },
  '副航點設置': { en: 'Secondary waypoint settings', ja: '副ウェイポイント設定', ko: '보조 웨이포인트 설정', fr: 'Réglages des waypoints secondaires', de: 'Neben-Wegpunkt-Einstellungen', es: 'Ajustes de waypoints secundarios', it: 'Impostazioni waypoint secondari' },
  '關': { en: 'Off', ja: 'オフ', ko: '끔', fr: 'Non', de: 'Aus', es: 'No', it: 'Off' },
  '距離': { en: 'Distance', ja: '距離', ko: '거리', fr: 'Distance', de: 'Distanz', es: 'Distancia', it: 'Distanza' },
  '配速': { en: 'Pace', ja: 'ペース', ko: '페이스', fr: 'Allure', de: 'Tempo', es: 'Ritmo', it: 'Passo' },
  '集體操作': { en: 'Bulk actions', ja: '一括操作', ko: '일괄 작업', fr: 'Actions groupées', de: 'Sammelaktionen', es: 'Acciones en lote', it: 'Azioni di gruppo' },
  '全主航點': { en: 'All main waypoints', ja: '全主要ウェイポイント', ko: '모든 주요 웨이포인트', fr: 'Tous les waypoints principaux', de: 'Alle Hauptwegpunkte', es: 'Todos los waypoints principales', it: 'Tutti i waypoint principali' },
  '全副航點': { en: 'All secondary waypoints', ja: '全副ウェイポイント', ko: '모든 보조 웨이포인트', fr: 'Tous les waypoints secondaires', de: 'Alle Neben-Wegpunkte', es: 'Todos los waypoints secundarios', it: 'Tutti i waypoint secondari' },
  '全航點': { en: 'All waypoints', ja: '全ウェイポイント', ko: '모든 웨이포인트', fr: 'Tous les waypoints', de: 'Alle Wegpunkte', es: 'Todos los waypoints', it: 'Tutti i waypoint' },
  '縮到最小': { en: 'Minimize', ja: '最小化', ko: '최소화', fr: 'Réduire', de: 'Minimieren', es: 'Minimizar', it: 'Riduci' },
  '切換大/小格': { en: 'Toggle detail', ja: '詳細/簡易切替', ko: '상세/간단 전환', fr: 'Détail/compact', de: 'Detail/kompakt', es: 'Detalle/compacto', it: 'Dettaglio/compatto' },
  '顯示設置': { en: 'Display settings', ja: '表示設定', ko: '표시 설정', fr: 'Affichage', de: 'Anzeige', es: 'Visualización', it: 'Visualizzazione' },
  '顯示天氣圖示': { en: 'Show weather icons', ja: '天気アイコンを表示', ko: '날씨 아이콘 표시', fr: 'Afficher les icônes météo', de: 'Wettersymbole anzeigen', es: 'Mostrar iconos del tiempo', it: 'Mostra icone meteo' },
  '主航點': { en: 'Main waypoints', ja: '主要ウェイポイント', ko: '주요 웨이포인트', fr: 'Waypoints principaux', de: 'Hauptwegpunkte', es: 'Waypoints principales', it: 'Waypoint principali' },
  '副航點': { en: 'Secondary waypoints', ja: '副ウェイポイント', ko: '보조 웨이포인트', fr: 'Waypoints secondaires', de: 'Neben-Wegpunkte', es: 'Waypoints secundarios', it: 'Waypoint secondari' },
  '詳細天氣資訊': { en: 'Detailed weather', ja: '詳細な天気', ko: '상세 날씨', fr: 'Météo détaillée', de: 'Detailliertes Wetter', es: 'Tiempo detallado', it: 'Meteo dettagliato' },
  '詳細集水區資訊': { en: 'Detailed catchment', ja: '詳細な集水域', ko: '상세 유역', fr: 'Bassin détaillé', de: 'Detailliertes Einzugsgebiet', es: 'Cuenca detallada', it: 'Bacino dettagliato' },
  '未勾選時,資訊卡只顯示切換鍵上方資訊與雨量/降雨機率/濕度/風速': { en: 'When off, the card shows only the info above the toggle plus rainfall / rain chance / humidity / wind', ja: 'オフのとき、カードは切替の上の情報と降水量／降水確率／湿度／風速のみ表示', ko: '끄면 카드에 전환 버튼 위 정보와 강수량/강수확률/습도/풍속만 표시됩니다', fr: 'Désactivé : la carte n’affiche que les infos au-dessus du sélecteur plus pluie / probabilité / humidité / vent', de: 'Aus: Die Karte zeigt nur die Infos über dem Umschalter sowie Niederschlag / -wahrscheinlichkeit / Luftfeuchte / Wind', es: 'Si se desactiva, la tarjeta solo muestra la info sobre el conmutador más lluvia / probabilidad / humedad / viento', it: 'Se disattivato, la scheda mostra solo le info sopra il selettore più pioggia / probabilità / umidità / vento' },
  '未勾選時,資訊卡集水區只顯示雨量/降雨機率/濕度/風速,不計算地形/水文': { en: 'When off, the catchment view shows only rainfall / rain chance / humidity / wind — no terrain / hydrology computed', ja: 'オフのとき、集水域ビューは降水量／降水確率／湿度／風速のみ表示し、地形／水文は計算しません', ko: '끄면 유역 보기에 강수량/강수확률/습도/풍속만 표시하고 지형/수문은 계산하지 않습니다', fr: 'Désactivé : la vue bassin n’affiche que pluie / probabilité / humidité / vent, sans calcul du relief / de l’hydrologie', de: 'Aus: Die Einzugsgebietsansicht zeigt nur Niederschlag / -wahrscheinlichkeit / Luftfeuchte / Wind — kein Gelände / keine Hydrologie', es: 'Si se desactiva, la vista de cuenca solo muestra lluvia / probabilidad / humedad / viento, sin calcular relieve / hidrología', it: 'Se disattivato, la vista bacino mostra solo pioggia / probabilità / umidità / vento, senza calcolare terreno / idrologia' },
  '航點置中': { en: 'Center waypoint', ja: 'ウェイポイントを中央へ', ko: '웨이포인트 중앙 정렬', fr: 'Centrer le waypoint', de: 'Wegpunkt zentrieren', es: 'Centrar waypoint', it: 'Centra waypoint' },
  // Side-panel 3-tab navigation and sections
  '規劃': { en: 'Plan', ja: '計画', ko: '계획', fr: 'Plan', de: 'Plan', es: 'Plan', it: 'Piano' },
  '顯示': { en: 'Display', ja: '表示', ko: '표시', fr: 'Affichage', de: 'Anzeige', es: 'Mostrar', it: 'Mostra' },
  '設置面板分頁': { en: 'Settings panel tabs', ja: '設定パネルのタブ', ko: '설정 패널 탭', fr: 'Onglets du panneau', de: 'Panel-Tabs', es: 'Pestañas del panel', it: 'Schede del pannello' },
  '天氣與集水區顯示': { en: 'Weather & catchment display', ja: '天気・集水域の表示', ko: '날씨 및 집수 구역 표시', fr: 'Affichage météo et bassin', de: 'Wetter- & Einzugsgebietsanzeige', es: 'Visualización de tiempo y cuenca', it: 'Visualizzazione meteo e bacino' },
  '進階': { en: 'More', ja: '詳細', ko: '고급', fr: 'Avancé', de: 'Mehr', es: 'Más', it: 'Altro' },
  '開啟天氣資訊面板': { en: 'Open weather info panel', ja: '天気情報パネルを開く', ko: '날씨 정보 패널 열기', fr: 'Ouvrir le panneau météo', de: 'Wetterinfo-Panel öffnen', es: 'Abrir panel del tiempo', it: 'Apri pannello meteo' },
  '開啟集水區面板': { en: 'Open catchment panel', ja: '集水域パネルを開く', ko: '집수 구역 패널 열기', fr: 'Ouvrir le panneau bassin', de: 'Einzugsgebiet-Panel öffnen', es: 'Abrir panel de cuenca', it: 'Apri pannello bacino' },
  '清除搜尋': { en: 'Clear search', ja: '検索をクリア', ko: '검색 지우기', fr: 'Effacer la recherche', de: 'Suche löschen', es: 'Borrar búsqueda', it: 'Cancella ricerca' },
  '目前路線': { en: 'Current route', ja: '現在のルート', ko: '현재 경로', fr: 'Itinéraire actuel', de: 'Aktuelle Route', es: 'Ruta actual', it: 'Percorso attuale' },
  '已保存': { en: 'Saved', ja: '保存済み', ko: '저장됨', fr: 'Enregistré', de: 'Gespeichert', es: 'Guardado', it: 'Salvato' },
  '離線包': { en: 'Offline packs', ja: 'オフラインパック', ko: '오프라인 팩', fr: 'Packs hors ligne', de: 'Offline-Pakete', es: 'Paquetes sin conexión', it: 'Pacchetti offline' },
  '匯入選項': { en: 'Import options', ja: 'インポート設定', ko: '가져오기 옵션', fr: 'Options d’import', de: 'Importoptionen', es: 'Opciones de importación', it: 'Opzioni importazione' },
  // Side-panel task-flow group bands
  '規劃與分析': { en: 'Plan & analyze', ja: '計画と分析', ko: '계획 및 분석', fr: 'Planification et analyse', de: 'Planen & Analysieren', es: 'Planificar y analizar', it: 'Pianifica e analizza' },
  '顯示與資料': { en: 'Display & data', ja: '表示とデータ', ko: '표시 및 데이터', fr: 'Affichage et données', de: 'Anzeige & Daten', es: 'Visualización y datos', it: 'Visualizzazione e dati' },
  '檔案': { en: 'Files', ja: 'ファイル', ko: '파일', fr: 'Fichiers', de: 'Dateien', es: 'Archivos', it: 'File' },
  '關於': { en: 'About', ja: 'について', ko: '정보', fr: 'À propos', de: 'Über', es: 'Acerca de', it: 'Informazioni' },
  // 集水區 switches — the feature's two halves, in load order (集水區域 then 水文資訊)
  '集水區域': { en: 'Catchment zone', ja: '集水域', ko: '집수 구역', fr: 'Zone du bassin', de: 'Einzugsgebiet', es: 'Zona de la cuenca', it: 'Zona del bacino' },
  '水文資訊': { en: 'Hydrology info', ja: '水文情報', ko: '수문 정보', fr: 'Infos hydrologiques', de: 'Hydrologie-Daten', es: 'Información hidrológica', it: 'Info idrologiche' },
  '集水範圍與地形數值。關閉後，量測工具、下方面板、3D 圖層與資訊卡的集水區功能都會鎖定': { en: 'The drainage zone and its terrain figures. When off, catchment is locked in the measure tool, bottom panel, 3D layer and info cards', ja: '集水範囲と地形の数値。オフにすると、計測ツール・下部パネル・3Dレイヤー・情報カードの集水域機能がロックされます', ko: '집수 범위와 지형 수치. 끄면 측정 도구, 하단 패널, 3D 레이어, 정보 카드의 집수 구역 기능이 잠깁니다', fr: 'L’étendue de drainage et ses valeurs de relief. Désactivé : le bassin versant est verrouillé dans l’outil de mesure, le panneau inférieur, la couche 3D et les fiches d’info', de: 'Der Entwässerungsumriss und seine Geländewerte. Aus: Einzugsgebiet ist im Messwerkzeug, im unteren Panel, in der 3D-Ebene und in den Infokarten gesperrt', es: 'La extensión de drenaje y sus valores de relieve. Si se desactiva, la cuenca queda bloqueada en la herramienta de medición, el panel inferior, la capa 3D y las tarjetas de info', it: 'L’estensione di drenaggio e i suoi valori di terreno. Se disattivato, il bacino è bloccato in strumento di misura, pannello inferiore, livello 3D e schede info' },
  '土壤含水量、逕流量與溪水暴漲/土石流風險等水文指標，依各欄日期時間計算。需要集水區域': { en: 'Hydrology indicators — soil moisture, runoff, flash-flood / debris-flow risk — computed for each column’s date and hour. Requires the catchment zone', ja: '土壌水分・流出量・鉄砲水／土石流リスクなどの水文指標を、各列の日時で計算します。集水域が必要です', ko: '토양 수분, 유출량, 급류/토석류 위험 등 수문 지표를 각 열의 날짜·시간 기준으로 계산합니다. 집수 구역이 필요합니다', fr: 'Indicateurs hydrologiques — humidité du sol, ruissellement, risque de crue soudaine / lave torrentielle — calculés pour la date et l’heure de chaque colonne. Nécessite la zone du bassin', de: 'Hydrologische Kennwerte — Bodenfeuchte, Abfluss, Sturzflut- / Murgang-Risiko — berechnet für Datum und Stunde jeder Spalte. Erfordert das Einzugsgebiet', es: 'Indicadores hidrológicos: humedad del suelo, escorrentía, riesgo de crecida súbita / flujo de derrubios, calculados para la fecha y hora de cada columna. Requiere la zona de la cuenca', it: 'Indicatori idrologici — umidità del suolo, deflusso, rischio di piena improvvisa / colata detritica — calcolati per data e ora di ogni colonna. Richiede la zona del bacino' },
  '集水區會讀取地形高程圖磚推算匯流範圍，資料量較大。地形結果與時間無關，算過就一直保留、不會過期，也不受天氣快取設定影響，直到按上面的清除為止。關閉後不會發出任何集水區請求，各航點的詳細集水區設定也會鎖定。': { en: 'Catchment reads elevation tiles to trace the drainage area, which is data-heavy. The terrain result is time-independent: once computed it is kept indefinitely, never expires, and ignores the weather-cache settings — until you press Clear above. When off, no catchment request is made and the per-waypoint detailed-catchment settings are locked.', ja: '集水域は標高タイルを読み込んで集水範囲を推定するため、データ量が多くなります。地形の結果は時刻に依存しないため、一度計算すれば期限切れにならず保持され、天気キャッシュ設定の影響も受けません（上の「消去」を押すまで）。オフにすると集水域のリクエストは行わず、ウェイポイントごとの詳細集水域設定もロックされます。', ko: '집수 구역은 고도 타일을 읽어 배수 범위를 계산하므로 데이터 사용량이 많습니다. 지형 결과는 시간과 무관하므로 한 번 계산하면 만료되지 않고 유지되며 날씨 캐시 설정의 영향도 받지 않습니다 (위의 지우기를 누를 때까지). 끄면 집수 구역 요청을 보내지 않고 웨이포인트별 상세 집수 구역 설정도 잠깁니다.', fr: 'Le bassin versant lit des tuiles d’altitude pour tracer la zone de drainage, ce qui consomme beaucoup de données. Le résultat du relief est indépendant du temps : une fois calculé il est conservé sans expirer et ignore les réglages du cache météo, jusqu’à ce que vous appuyiez sur Effacer ci-dessus. Désactivé, aucune requête de bassin n’est émise et les réglages de bassin détaillé par waypoint sont verrouillés.', de: 'Das Einzugsgebiet liest Höhenkacheln, um das Entwässerungsgebiet zu bestimmen — das ist datenintensiv. Das Geländeergebnis ist zeitunabhängig: einmal berechnet bleibt es erhalten, läuft nie ab und ignoriert die Wetter-Cache-Einstellungen — bis du oben auf Löschen drückst. Aus: keine Einzugsgebiets-Anfragen, und die Detail-Einstellungen je Wegpunkt sind gesperrt.', es: 'La cuenca lee teselas de elevación para trazar el área de drenaje, lo que consume muchos datos. El resultado del relieve es independiente del tiempo: una vez calculado se conserva sin caducar e ignora los ajustes de caché meteorológica, hasta que pulses Borrar arriba. Si se desactiva, no se envía ninguna solicitud de cuenca y los ajustes de cuenca detallada por waypoint quedan bloqueados.', it: 'Il bacino legge tasselli di quota per tracciare l’area di drenaggio, con un consumo dati elevato. Il risultato del terreno è indipendente dal tempo: una volta calcolato viene conservato senza scadere e ignora le impostazioni della cache meteo, finché non premi Cancella qui sopra. Se disattivato, non viene inviata alcuna richiesta e le impostazioni di bacino dettagliato per waypoint sono bloccate.' },
  '清除集水區資料': { en: 'Clear catchment data', ja: '集水域データを消去', ko: '집수 구역 데이터 지우기', fr: 'Effacer les données de bassin', de: 'Einzugsgebietsdaten löschen', es: 'Borrar datos de cuenca', it: 'Cancella dati bacino' },
  '清除已保留的集水區地形資料與各航點讀數': { en: 'Clear the retained catchment terrain data and every waypoint read-out', ja: '保持している集水域の地形データと各ウェイポイントの数値を消去します', ko: '보관 중인 집수 구역 지형 데이터와 웨이포인트별 수치를 지웁니다', fr: 'Efface les données de relief du bassin conservées et les valeurs de chaque waypoint', de: 'Löscht die gespeicherten Einzugsgebiets-Geländedaten und alle Wegpunkt-Werte', es: 'Borra los datos de relieve de cuenca conservados y las lecturas de cada waypoint', it: 'Cancella i dati di terreno del bacino conservati e le letture di ogni waypoint' },
  '已清除集水區資料': { en: 'Catchment data cleared', ja: '集水域データを消去しました', ko: '집수 구역 데이터를 지웠습니다', fr: 'Données de bassin effacées', de: 'Einzugsgebietsdaten gelöscht', es: 'Datos de cuenca borrados', it: 'Dati bacino cancellati' },
  '集水區功能已關閉': { en: 'Catchment is turned off', ja: '集水域機能はオフです', ko: '집수 구역 기능이 꺼져 있습니다', fr: 'Le bassin versant est désactivé', de: 'Einzugsgebiet ist ausgeschaltet', es: 'La cuenca está desactivada', it: 'Il bacino è disattivato' },
  '集水區功能已關閉（可在左下「集水區」開啟）': { en: 'Catchment is turned off (enable it in the bottom-left Catchment tool)', ja: '集水域機能はオフです（左下の「集水区」ツールで有効化できます）', ko: '집수 구역 기능이 꺼져 있습니다 (왼쪽 아래 「집수 구역」 도구에서 켤 수 있습니다)', fr: 'Le bassin versant est désactivé (activez-le dans l’outil « Bassin versant » en bas à gauche)', de: 'Einzugsgebiet ist ausgeschaltet (im Werkzeug „Einzugsgebiet“ unten links aktivierbar)', es: 'La cuenca está desactivada (actívala en la herramienta «Cuenca» abajo a la izquierda)', it: 'Il bacino è disattivato (attivalo nello strumento «Bacino» in basso a sinistra)' },
  '天氣資訊': { en: 'Weather info', ja: '天気情報', ko: '날씨 정보', fr: 'Infos météo', de: 'Wetterinfo', es: 'Info del tiempo', it: 'Info meteo' },
  '啟用天氣資訊': { en: 'Enable weather info', ja: '天気情報を有効化', ko: '날씨 정보 사용', fr: 'Activer les infos météo', de: 'Wetterinfo aktivieren', es: 'Activar info del tiempo', it: 'Abilita info meteo' },
  '關閉天氣資訊': { en: 'Close weather info', ja: '天気情報を閉じる', ko: '날씨 정보 닫기', fr: 'Fermer les infos météo', de: 'Wetterinfo schließen', es: 'Cerrar info del tiempo', it: 'Chiudi info meteo' },
  '關閉集水區': { en: 'Close catchment', ja: '集水域を閉じる', ko: '집수 구역 닫기', fr: 'Fermer le bassin versant', de: 'Einzugsgebiet schließen', es: 'Cerrar cuenca', it: 'Chiudi bacino' },
  '天氣資訊未啟用或尚未載入': { en: 'Weather info is disabled or not loaded yet', ja: '天気情報が無効、または未読み込みです', ko: '날씨 정보가 꺼져 있거나 아직 로드되지 않았습니다', fr: 'Infos météo désactivées ou pas encore chargées', de: 'Wetterinfo deaktiviert oder noch nicht geladen', es: 'Info del tiempo desactivada o aún sin cargar', it: 'Info meteo disattivate o non ancora caricate' },
  '集水區尚未載入': { en: 'Catchment not loaded yet', ja: '集水域は未読み込みです', ko: '집수 구역이 아직 로드되지 않았습니다', fr: 'Bassin versant pas encore chargé', de: 'Einzugsgebiet noch nicht geladen', es: 'Cuenca aún sin cargar', it: 'Bacino non ancora caricato' },
  '詳細資訊已鎖定：請先在左下「天氣資訊」/「集水區」功能啟用並載入': { en: 'Details locked: enable and load Weather info / Catchment from the bottom-left tools first', ja: '詳細はロック中：左下の「天気情報」/「集水域」を有効化して読み込んでください', ko: '상세 정보가 잠겨 있습니다: 왼쪽 아래 「날씨 정보」/「집수 구역」을 켜고 로드하세요', fr: 'Détails verrouillés : activez et chargez d’abord « Infos météo » / « Bassin versant » en bas à gauche', de: 'Details gesperrt: zuerst „Wetterinfo“ / „Einzugsgebiet“ unten links aktivieren und laden', es: 'Detalles bloqueados: activa y carga primero «Info del tiempo» / «Cuenca» abajo a la izquierda', it: 'Dettagli bloccati: abilita e carica prima «Info meteo» / «Bacino» in basso a sinistra' },
  '匯入設置': { en: 'Import settings', ja: 'インポート設定', ko: '가져오기 설정', fr: 'Réglages d’import', de: 'Import-Einstellungen', es: 'Ajustes de importación', it: 'Impostazioni importazione' },
  '匯入自動排序': { en: 'Auto-sort imports', ja: 'インポートを自動並べ替え', ko: '가져오기 자동 정렬', fr: 'Tri automatique à l’import', de: 'Importe automatisch sortieren', es: 'Ordenar importación automáticamente', it: 'Ordina import automaticamente' },
  '匯入自動命名': { en: 'Auto-name imports', ja: 'インポートを自動命名', ko: '가져오기 자동 이름 지정', fr: 'Nommer automatiquement à l’import', de: 'Importe automatisch benennen', es: 'Nombrar importación automáticamente', it: 'Nomina import automaticamente' },
  '路線統計': { en: 'Route stats', ja: 'ルート統計', ko: '루트 통계', fr: 'Statistiques', de: 'Routenstatistik', es: 'Estadísticas', it: 'Statistiche percorso' },
  '總距離': { en: 'Total distance', ja: '総距離', ko: '총거리', fr: 'Distance totale', de: 'Gesamtdistanz', es: 'Distancia total', it: 'Distanza totale' },
  '預估時間': { en: 'Estimated time', ja: '予想時間', ko: '예상 시간', fr: 'Temps estimé', de: 'Geschätzte Zeit', es: 'Tiempo estimado', it: 'Tempo stimato' },
  '起點海拔': { en: 'Start elevation', ja: '開始標高', ko: '출발 고도', fr: 'Altitude départ', de: 'Starthöhe', es: 'Altitud inicial', it: 'Quota partenza' },
  '終點海拔': { en: 'End elevation', ja: '終了標高', ko: '도착 고도', fr: 'Altitude arrivée', de: 'Zielhöhe', es: 'Altitud final', it: 'Quota arrivo' },
  '最高海拔': { en: 'Highest elevation', ja: '最高標高', ko: '최고 고도', fr: 'Altitude max', de: 'Max. Höhe', es: 'Altitud máxima', it: 'Quota massima' },
  '最低海拔': { en: 'Lowest elevation', ja: '最低標高', ko: '최저 고도', fr: 'Altitude min', de: 'Min. Höhe', es: 'Altitud mínima', it: 'Quota minima' },
  '總爬升': { en: 'Total ascent', ja: '累積上昇', ko: '총 상승고도', fr: 'Dénivelé positif', de: 'Gesamtaufstieg', es: 'Ascenso total', it: 'Dislivello positivo' },
  '總下降': { en: 'Total descent', ja: '累積下降', ko: '총 하강고도', fr: 'Dénivelé négatif', de: 'Gesamtabstieg', es: 'Descenso total', it: 'Dislivello negativo' },
  '消耗熱量': { en: 'Calories burned', ja: '消費カロリー', ko: '소모 칼로리', fr: 'Calories dépensées', de: 'Kalorienverbrauch', es: 'Calorías quemadas', it: 'Calorie consumate' },
  '建議補給': { en: 'Suggested fueling', ja: '補給目安', ko: '보급 권장량', fr: 'Ravitaillement conseillé', de: 'Empfohlene Verpflegung', es: 'Avituallamiento sugerido', it: 'Rifornimento consigliato' },
  '天氣設置': { en: 'Weather settings', ja: '天気設定', ko: '날씨 설정', fr: 'Réglages météo', de: 'Wetter-Einstellungen', es: 'Ajustes meteorológicos', it: 'Impostazioni meteo' },
  '天氣快取': { en: 'Weather cache', ja: '天気キャッシュ', ko: '날씨 캐시', fr: 'Cache météo', de: 'Wetter-Cache', es: 'Caché meteorológica', it: 'Cache meteo' },
  '更多指標': { en: 'More metrics', ja: 'その他の指標', ko: '추가 지표', fr: 'Plus de mesures', de: 'Weitere Werte', es: 'Más métricas', it: 'Altri dati' },
  '啟用天氣快取': { en: 'Enable weather cache', ja: '天気キャッシュを有効化', ko: '날씨 캐시 사용', fr: 'Activer le cache météo', de: 'Wetter-Cache aktivieren', es: 'Activar caché meteorológica', it: 'Attiva cache meteo' },
  '優先套用附近已更新的天氣資料，減少重複 API 請求': { en: 'Prefer recently updated nearby weather data to reduce duplicate API requests', ja: '近くの更新済み天気データを優先し、重複APIリクエストを減らします', ko: '가까운 최신 날씨 데이터를 우선 사용하여 중복 API 요청을 줄입니다', fr: 'Utilise d’abord les données météo voisines récentes afin de réduire les appels API en double', de: 'Bevorzugt nahe, kürzlich aktualisierte Wetterdaten und reduziert doppelte API-Anfragen', es: 'Prioriza datos meteorológicos cercanos y recientes para reducir solicitudes API duplicadas', it: 'Preferisce dati meteo vicini aggiornati per ridurre richieste API duplicate' },
  '新航點可套用此距離內的既有天氣資料': { en: 'New waypoints can reuse existing weather data within this distance', ja: '新しいウェイポイントはこの距離内の既存天気データを再利用できます', ko: '새 웨이포인트는 이 거리 안의 기존 날씨 데이터를 재사용할 수 있습니다', fr: 'Les nouveaux waypoints peuvent réutiliser les données météo existantes dans cette distance', de: 'Neue Wegpunkte können vorhandene Wetterdaten innerhalb dieser Entfernung verwenden', es: 'Los nuevos waypoints pueden reutilizar datos meteorológicos dentro de esta distancia', it: 'I nuovi waypoint possono riusare dati meteo entro questa distanza' },
  '新航點可套用此高度差內的既有天氣資料': { en: 'New waypoints can reuse existing weather data within this elevation difference', ja: '新しいウェイポイントはこの標高差内の既存天気データを再利用できます', ko: '새 웨이포인트는 이 고도 차이 안의 기존 날씨 데이터를 재사용할 수 있습니다', fr: 'Les nouveaux waypoints peuvent réutiliser les données dans cet écart d’altitude', de: 'Neue Wegpunkte können vorhandene Daten innerhalb dieses Höhenunterschieds verwenden', es: 'Los nuevos waypoints pueden reutilizar datos dentro de esta diferencia de altitud', it: 'I nuovi waypoint possono riusare dati entro questo dislivello' },
  '資料最後更新超過設定天數會自動清除': { en: 'Data is cleared when its last update is older than the configured number of days', ja: '最終更新が設定日数を超えたデータは自動削除されます', ko: '마지막 업데이트가 설정 일수보다 오래된 데이터는 자동 삭제됩니다', fr: 'Les données sont supprimées quand leur dernière mise à jour dépasse le nombre de jours défini', de: 'Daten werden gelöscht, wenn die letzte Aktualisierung älter als die eingestellte Tageszahl ist', es: 'Los datos se borran cuando su última actualización supera los días configurados', it: 'I dati vengono eliminati quando l’ultimo aggiornamento supera i giorni impostati' },
  '距離相近': { en: 'Nearby distance', ja: '近接距離', ko: '가까운 거리', fr: 'Distance proche', de: 'Nahe Entfernung', es: 'Distancia cercana', it: 'Distanza vicina' },
  '高度相近': { en: 'Elevation delta', ja: '標高差', ko: '고도 차이', fr: 'Écart d’altitude', de: 'Höhenunterschied', es: 'Diferencia de altitud', it: 'Dislivello' },
  '最後更新超過': { en: 'Last update older than', ja: '最終更新が超過', ko: '마지막 업데이트 초과', fr: 'Dernière mise à jour >', de: 'Letzte Aktualisierung älter als', es: 'Última actualización mayor que', it: 'Ultimo aggiornamento oltre' },
  '點擊「更新天氣」會清除臨時庫；清理條件依資料最後更新時間判斷。': { en: 'Tap “Update weather” to clear the temporary database; cleanup uses the data update time.', ja: '「天気を更新」を押すと一時データベースを消去します。削除判定はデータの更新時刻を使います。', ko: '“날씨 업데이트”를 누르면 임시 데이터베이스가 비워지며, 정리는 데이터 업데이트 시간을 기준으로 합니다.', fr: 'Touchez « Mettre à jour la météo » pour vider la base temporaire ; le nettoyage utilise l’heure de mise à jour des données.', de: '„Wetter aktualisieren“ leert die temporäre Datenbank; bereinigt wird nach Aktualisierungszeit der Daten.', es: '“Actualizar tiempo” borra la base temporal; la limpieza usa la hora de actualización de los datos.', it: '“Aggiorna meteo” svuota il database temporaneo; la pulizia usa l’ora di aggiornamento dei dati.' },
  '雷達': { en: 'Radar', ja: 'レーダー', ko: '레이더', fr: 'Radar', de: 'Radar', es: 'Radar', it: 'Radar' },
  '雷暴': { en: 'Thunderstorms', ja: '雷雨', ko: '뇌우', fr: 'Orages', de: 'Gewitter', es: 'Tormentas', it: 'Temporali' },
  '累積雨量': { en: 'Rain accumulation', ja: '積算雨量', ko: '누적 강수량', fr: 'Cumul de pluie', de: 'Regenmenge', es: 'Lluvia acumulada', it: 'Accumulo pioggia' },
  '波浪': { en: 'Waves', ja: '波', ko: '파도', fr: 'Vagues', de: 'Wellen', es: 'Olas', it: 'Onde' },
  '空氣品質': { en: 'Air quality', ja: '空気質', ko: '대기질', fr: 'Qualité de l’air', de: 'Luftqualität', es: 'Calidad del aire', it: 'Qualità dell’aria' },
  '比較預報': { en: 'Compare models', ja: '予報比較', ko: '예보 비교', fr: 'Comparer les modèles', de: 'Modelle vergleichen', es: 'Comparar modelos', it: 'Confronta modelli' },
  '操作說明': { en: 'Instructions', ja: '操作説明', ko: '사용 방법', fr: 'Mode d’emploi', de: 'Anleitung', es: 'Instrucciones', it: 'Istruzioni' },
  '天氣圖層': { en: 'Weather layer', ja: '天気レイヤー', ko: '날씨 레이어', fr: 'Couche météo', de: 'Wetterebene', es: 'Capa meteorológica', it: 'Layer meteo' },
  '預報模式': { en: 'Forecast model', ja: '予報モデル', ko: '예보 모델', fr: 'Modèle de prévision', de: 'Vorhersagemodell', es: 'Modelo de previsión', it: 'Modello previsionale' },
  '降雨': { en: 'Rain', ja: '雨', ko: '비', fr: 'Pluie', de: 'Regen', es: 'Lluvia', it: 'Pioggia' },
  '雲': { en: 'Clouds', ja: '雲', ko: '구름', fr: 'Nuages', de: 'Wolken', es: 'Nubes', it: 'Nuvole' },
  '在 Windy 開啟「溫度」圖層': { en: 'Open the “Temperature” layer in Windy', ja: 'Windyで「気温」レイヤーを開く', ko: 'Windy에서 “기온” 레이어 열기', fr: 'Ouvrir la couche « Température » dans Windy', de: 'Ebene „Temperatur“ in Windy öffnen', es: 'Abrir la capa “Temperatura” en Windy', it: 'Apri il layer “Temperatura” in Windy' },
  '在 Windy 開啟「降雨」圖層': { en: 'Open the “Rain” layer in Windy', ja: 'Windyで「雨」レイヤーを開く', ko: 'Windy에서 “비” 레이어 열기', fr: 'Ouvrir la couche « Pluie » dans Windy', de: 'Ebene „Regen“ in Windy öffnen', es: 'Abrir la capa “Lluvia” en Windy', it: 'Apri il layer “Pioggia” in Windy' },
  '在 Windy 開啟「風速」圖層': { en: 'Open the “Wind speed” layer in Windy', ja: 'Windyで「風速」レイヤーを開く', ko: 'Windy에서 “풍속” 레이어 열기', fr: 'Ouvrir la couche « Vent » dans Windy', de: 'Ebene „Wind“ in Windy öffnen', es: 'Abrir la capa “Viento” en Windy', it: 'Apri il layer “Vento” in Windy' },
  '在 Windy 開啟「雲」圖層': { en: 'Open the “Clouds” layer in Windy', ja: 'Windyで「雲」レイヤーを開く', ko: 'Windy에서 “구름” 레이어 열기', fr: 'Ouvrir la couche « Nuages » dans Windy', de: 'Ebene „Wolken“ in Windy öffnen', es: 'Abrir la capa “Nubes” en Windy', it: 'Apri il layer “Nuvole” in Windy' },
  '點擊高度圖左方的': { en: 'Use the', ja: '標高グラフ左側の', ko: '고도 그래프 왼쪽의', fr: 'Utilisez le bouton', de: 'Nutze die Schaltfläche', es: 'Usa el botón', it: 'Usa il pulsante' },
  '按鈕，天氣卡可透過': { en: 'button beside the elevation chart. Weather cards use', ja: 'ボタンを押すと、天気カードは', ko: '버튼을 누르면 날씨 카드가', fr: 'à gauche du profil d’altitude. Les cartes météo utilisent', de: 'links am Höhenprofil. Wetterkarten nutzen', es: 'junto al perfil de elevación. Las tarjetas del tiempo usan', it: 'accanto al profilo altimetrico. Le schede meteo usano' },
  '取得：': { en: 'to fetch:', ja: 'から取得します：', ko: '에서 가져옵니다:', fr: 'pour récupérer :', de: 'für den Abruf von:', es: 'para obtener:', it: 'per ottenere:' },
  '預報模式：未來': { en: 'Forecast mode: weather for the next', ja: '予報モード：今後', ko: '예보 모드: 앞으로', fr: 'Mode prévision : météo des', de: 'Vorhersagemodus: Wetter für die nächsten', es: 'Modo previsión: tiempo de los próximos', it: 'Modalità previsione: meteo per i prossimi' },
  '內的天氣。': { en: '.', ja: '分の天気。', ko: '동안의 날씨.', fr: '.', de: '.', es: '.', it: '.' },
  '歷史模式：可追溯至': { en: 'Historical mode: data back to', ja: '履歴モード：', ko: '과거 모드:', fr: 'Mode historique : données depuis', de: 'Historischer Modus: Daten zurück bis', es: 'Modo histórico: datos desde', it: 'Modalità storica: dati dal' },
  '起的資料。': { en: '.', ja: '以降のデータ。', ko: '이후의 데이터.', fr: '.', de: '.', es: '.', it: '.' },
  '設定在': { en: 'Set the default layer and forecast model used when opening', ja: '', ko: '', fr: 'Définissez la couche et le modèle de prévision par défaut utilisés à l’ouverture de', de: 'Lege Ebene und Vorhersagemodell fest, die beim Öffnen in', es: 'Define la capa y el modelo de previsión predeterminados al abrir', it: 'Imposta layer e modello previsionale predefiniti quando apri' },
  '中開啟時預設的圖層與預報模式。': { en: '.', ja: 'で開くときの既定レイヤーと予報モデルを設定します。', ko: '에서 열 때 사용할 기본 레이어와 예보 모델을 설정합니다.', fr: '.', de: 'verwendet werden.', es: '.', it: '.' },
  '註：Windy 本身的預報範圍視其版本而定': { en: 'Note: Windy forecast range depends on the Windy plan', ja: '注：Windy自体の予報期間はプランにより異なります', ko: '참고: Windy 자체 예보 범위는 플랜에 따라 다릅니다', fr: 'Remarque : la portée des prévisions Windy dépend de l’offre Windy', de: 'Hinweis: Der Windy-Vorhersagezeitraum hängt vom Windy-Tarif ab', es: 'Nota: el alcance de previsión de Windy depende del plan de Windy', it: 'Nota: l’intervallo delle previsioni Windy dipende dal piano Windy' },
  '(免費版約': { en: '(free plan about', ja: '（無料版は約', ko: '(무료 플랜은 약', fr: '(offre gratuite environ', de: '(kostenlos etwa', es: '(plan gratuito aprox.', it: '(piano gratuito circa' },
  '，付費版可達': { en: ', paid plan up to', ja: '、有料版は最大', ko: ', 유료 플랜은 최대', fr: ', offre payante jusqu’à', de: ', kostenpflichtig bis zu', es: ', plan de pago hasta', it: ', piano a pagamento fino a' },
  ')。': { en: ').', ja: '）。', ko: ').', fr: ').', de: ').', es: ').', it: ').' },
  '前一天': { en: 'Previous day', ja: '前日', ko: '이전 날', fr: 'Jour précédent', de: 'Voriger Tag', es: 'Día anterior', it: 'Giorno precedente' },
  '後一天': { en: 'Next day', ja: '翌日', ko: '다음 날', fr: 'Jour suivant', de: 'Nächster Tag', es: 'Día siguiente', it: 'Giorno successivo' },
  '前一小時': { en: 'Previous hour', ja: '1時間前', ko: '이전 시간', fr: 'Heure précédente', de: 'Vorige Stunde', es: 'Hora anterior', it: 'Ora precedente' },
  '後一小時': { en: 'Next hour', ja: '1時間後', ko: '다음 시간', fr: 'Heure suivante', de: 'Nächste Stunde', es: 'Hora siguiente', it: 'Ora successiva' },
  '所有日期 ±1 天': { en: 'All dates ±1 day', ja: '全日付 ±1日', ko: '모든 날짜 ±1일', fr: 'Toutes les dates ±1 jour', de: 'Alle Daten ±1 Tag', es: 'Todas las fechas ±1 día', it: 'Tutte le date ±1 giorno' },
  '所有時間 ±1 小時': { en: 'All times ±1 hour', ja: '全時刻 ±1時間', ko: '모든 시간 ±1시간', fr: 'Toutes les heures ±1 h', de: 'Alle Zeiten ±1 Std.', es: 'Todas las horas ±1 h', it: 'Tutti gli orari ±1 h' },
  '起終點海拔': { en: 'Start/end elevation', ja: '起終点標高', ko: '출발/도착 고도', fr: 'Altitude départ/arrivée', de: 'Start-/Zielhöhe', es: 'Altitud inicio/final', it: 'Quota partenza/arrivo' },
  '折返點海拔': { en: 'Turnaround elevation', ja: '折返し点標高', ko: '반환점 고도', fr: 'Altitude du demi-tour', de: 'Umkehrpunkthöhe', es: 'Altitud del retorno', it: 'Quota punto di ritorno' },
  '手機版天氣卡': { en: 'Mobile weather cards', ja: 'モバイル版天気カード', ko: '모바일 날씨 카드', fr: 'Cartes météo mobile', de: 'Wetterkarten mobil', es: 'Tarjetas del tiempo en móvil', it: 'Schede meteo mobile' },
  '上滑': { en: 'Swipe up', ja: '上へスワイプ', ko: '위로 스와이프', fr: 'Balayer vers le haut', de: 'Nach oben wischen', es: 'Deslizar arriba', it: 'Scorri in su' },
  '下滑': { en: 'Swipe down', ja: '下へスワイプ', ko: '아래로 스와이프', fr: 'Balayer vers le bas', de: 'Nach unten wischen', es: 'Deslizar abajo', it: 'Scorri in giù' },
  '左右輕掃': { en: 'Swipe left/right', ja: '左右にスワイプ', ko: '좌우로 스와이프', fr: 'Balayer gauche/droite', de: 'Links/rechts wischen', es: 'Deslizar izq./der.', it: 'Scorri sx/dx' },
  '切換 詳細/簡要 模式': { en: 'switch full/compact mode', ja: '詳細/簡易モードを切り替え', ko: '상세/간단 모드 전환', fr: 'basculer entre détail et compact', de: 'Detail-/Kompaktmodus wechseln', es: 'cambiar modo detallado/compacto', it: 'passa tra dettaglio/compatto' },
  '關閉天氣卡': { en: 'close the weather card', ja: '天気カードを閉じる', ko: '날씨 카드 닫기', fr: 'fermer la carte météo', de: 'Wetterkarte schließen', es: 'cerrar la tarjeta del tiempo', it: 'chiudi la scheda meteo' },
  '切換點位': { en: 'move between points', ja: '地点を切り替え', ko: '지점 전환', fr: 'passer d’un point à l’autre', de: 'zwischen Punkten wechseln', es: 'cambiar de punto', it: 'cambia punto' },
  '標籤與卡片均支援集體連動': { en: 'Labels and cards both support linked bulk actions', ja: 'ラベルとカードは一括連動操作に対応しています', ko: '라벨과 카드는 모두 일괄 연동 작업을 지원합니다', fr: 'Les libellés et cartes prennent en charge les actions groupées', de: 'Labels und Karten unterstützen gekoppelte Sammelaktionen', es: 'Etiquetas y tarjetas admiten acciones en lote vinculadas', it: 'Etichette e schede supportano azioni di gruppo collegate' },
  '電腦版快捷鍵': { en: 'Desktop shortcuts', ja: 'デスクトップショートカット', ko: '데스크톱 단축키', fr: 'Raccourcis clavier', de: 'Desktop-Tastenkürzel', es: 'Atajos de escritorio', it: 'Scorciatoie desktop' },
  '展開/縮放或關閉卡片': { en: 'expand, minimize, or close a card', ja: 'カードを展開/最小化または閉じる', ko: '카드 펼치기/축소 또는 닫기', fr: 'déployer, réduire ou fermer une carte', de: 'Karte erweitern, minimieren oder schließen', es: 'expandir, minimizar o cerrar tarjeta', it: 'espandi, riduci o chiudi una scheda' },
  '左右切換點位': { en: 'switch points left/right', ja: '左右の地点に切り替え', ko: '좌우 지점 전환', fr: 'changer de point à gauche/droite', de: 'Punkte links/rechts wechseln', es: 'cambiar punto izquierda/derecha', it: 'cambia punto a sinistra/destra' },
  '復原 /': { en: 'undo /', ja: '元に戻す /', ko: '실행 취소 /', fr: 'annuler /', de: 'rückgängig /', es: 'deshacer /', it: 'annulla /' },
  '重做': { en: 'redo', ja: 'やり直し', ko: '다시 실행', fr: 'rétablir', de: 'wiederholen', es: 'rehacer', it: 'ripeti' },
  '關閉搜尋結果或選單': { en: 'close search results or menus', ja: '検索結果またはメニューを閉じる', ko: '검색 결과 또는 메뉴 닫기', fr: 'fermer les résultats ou menus', de: 'Suchergebnisse oder Menüs schließen', es: 'cerrar resultados o menús', it: 'chiudi risultati o menu' },
  '航點': { en: 'waypoint', ja: 'ウェイポイント', ko: '웨이포인트', fr: 'waypoint', de: 'Wegpunkt', es: 'waypoint', it: 'waypoint' },
  '軌跡': { en: 'track', ja: '軌跡', ko: '트랙', fr: 'trace', de: 'Track', es: 'traza', it: 'traccia' },
  '天氣卡': { en: 'weather card', ja: '天気カード', ko: '날씨 카드', fr: 'carte météo', de: 'Wetterkarte', es: 'tarjeta del tiempo', it: 'scheda meteo' },
  '游標': { en: 'cursor', ja: 'カーソル', ko: '커서', fr: 'curseur', de: 'Cursor', es: 'cursor', it: 'cursore' },
  '剪貼簿': { en: 'clipboard', ja: 'クリップボード', ko: '클립보드', fr: 'presse-papiers', de: 'Zwischenablage', es: 'portapapeles', it: 'appunti' },
  '拖曳': { en: 'drag', ja: 'ドラッグ', ko: '드래그', fr: 'glisser', de: 'ziehen', es: 'arrastrar', it: 'trascina' },
  '雙擊': { en: 'double-click', ja: 'ダブルクリック', ko: '두 번 클릭', fr: 'double-cliquez', de: 'Doppelklick', es: 'doble clic', it: 'doppio clic' },
  '長按': { en: 'long-press', ja: '長押し', ko: '길게 누르기', fr: 'appui long', de: 'Langdruck', es: 'mantener pulsado', it: 'pressione lunga' },
  '右鍵': { en: 'right-click', ja: '右クリック', ko: '우클릭', fr: 'clic droit', de: 'Rechtsklick', es: 'clic derecho', it: 'clic destro' },
  '展開': { en: 'expand', ja: '展開', ko: '펼치기', fr: 'déployer', de: 'erweitern', es: 'expandir', it: 'espandi' },
  '收合': { en: 'collapse', ja: '折りたたみ', ko: '접기', fr: 'replier', de: 'einklappen', es: 'plegar', it: 'chiudi' },
  '縮小': { en: 'minimize', ja: '小さく', ko: '작게', fr: 'réduire', de: 'verkleinern', es: 'reducir', it: 'riduci' },
  '集體連動': { en: 'linked bulk actions', ja: '一括連動操作', ko: '일괄 연동 작업', fr: 'actions groupées liées', de: 'gekoppelte Sammelaktionen', es: 'acciones en lote vinculadas', it: 'azioni di gruppo collegate' },
  '候選路線': { en: 'route option', ja: '候補ルート', ko: '후보 루트', fr: 'option d’itinéraire', de: 'Routenoption', es: 'opción de ruta', it: 'opzione percorso' },
  '候選卡': { en: 'option card', ja: '候補カード', ko: '후보 카드', fr: 'carte option', de: 'Optionskarte', es: 'tarjeta de opción', it: 'scheda opzione' },
  '主路線': { en: 'main route', ja: '主ルート', ko: '주 루트', fr: 'itinéraire principal', de: 'Hauptroute', es: 'ruta principal', it: 'percorso principale' },
  '移除區': { en: 'Remove zone', ja: '削除エリア', ko: '제거 영역', fr: 'zone Supprimer', de: 'Entfernen-Bereich', es: 'zona Quitar', it: 'zona Rimuovi' },
  '取消區': { en: 'Cancel zone', ja: 'キャンセルエリア', ko: '취소 영역', fr: 'zone Annuler', de: 'Abbrechen-Bereich', es: 'zona Cancelar', it: 'zona Annulla' },
  'GPS 游標與定位': { en: 'GPS cursor and location', ja: 'GPSカーソルと現在地', ko: 'GPS 커서와 위치', fr: 'Curseur GPS et localisation', de: 'GPS-Cursor und Standort', es: 'Cursor GPS y ubicación', it: 'Cursore GPS e posizione' },
  '點擊右側': { en: 'Tap the', ja: '右側の', ko: '오른쪽의', fr: 'Touchez le', de: 'Tippe auf die', es: 'Toca el', it: 'Tocca il' },
  '定位按鈕': { en: 'location button', ja: '現在地ボタン', ko: '위치 버튼', fr: 'bouton de localisation', de: 'Standort-Schaltfläche', es: 'botón de ubicación', it: 'pulsante posizione' },
  '放置游標': { en: 'to place the cursor', ja: 'を押してカーソルを置く', ko: '눌러 커서를 배치', fr: 'pour placer le curseur', de: 'zum Setzen des Cursors', es: 'para colocar el cursor', it: 'per posizionare il cursore' },
  '點擊/長按游標可': { en: 'Tap or long-press the cursor to', ja: 'カーソルをタップ/長押しして', ko: '커서를 탭하거나 길게 눌러', fr: 'Touchez ou appuyez longuement sur le curseur pour', de: 'Tippe oder drücke lang auf den Cursor, um ihn', es: 'Toca o mantén pulsado el cursor para', it: 'Tocca o tieni premuto il cursore per' },
  '或查詢天氣': { en: 'or check weather', ja: '、または天気を確認', ko: '또는 날씨 확인', fr: 'ou consulter la météo', de: 'oder Wetter abzufragen', es: 'o consultar el tiempo', it: 'o controllare il meteo' },
  '我的最愛與匯出': { en: 'Favorites and export', ja: 'お気に入りと書き出し', ko: '즐겨찾기와 내보내기', fr: 'Favoris et export', de: 'Favoriten und Export', es: 'Favoritos y exportación', it: 'Preferiti ed esportazione' },
  '星號': { en: 'star', ja: '星', ko: '별표', fr: 'l’étoile', de: 'Stern', es: 'estrella', it: 'stella' },
  '儲存路線，上限 10 筆': { en: 'to save a route; limit 10 entries', ja: 'でルートを保存（上限10件）', ko: '눌러 루트 저장, 최대 10개', fr: 'pour enregistrer l’itinéraire ; limite de 10', de: 'zum Speichern einer Route, maximal 10 Einträge', es: 'para guardar la ruta; límite de 10', it: 'per salvare il percorso; limite 10' },
  '支援匯出 GPX、KML 與離線地圖包': { en: 'Exports GPX, KML, and offline map packs', ja: 'GPX、KML、オフライン地図パックを書き出せます', ko: 'GPX, KML 및 오프라인 지도 팩 내보내기 지원', fr: 'Export GPX, KML et packs de cartes hors ligne', de: 'Exportiert GPX, KML und Offline-Kartenpakete', es: 'Exporta GPX, KML y paquetes de mapas offline', it: 'Esporta GPX, KML e pacchetti mappa offline' },
  '路線規劃說明': { en: 'Route planning tips', ja: 'ルート計画のヒント', ko: '루트 계획 안내', fr: 'Conseils de planification', de: 'Hinweise zur Routenplanung', es: 'Consejos de planificación', it: 'Suggerimenti percorso' },
  '依序點選地圖即可建立航點；拖曳航點可微調路線位置': { en: 'Click the map in order to create waypoints; drag waypoints to fine-tune the route', ja: '地図を順にクリックしてウェイポイントを作成し、ドラッグしてルート位置を微調整できます', ko: '지도에서 순서대로 클릭해 웨이포인트를 만들고, 드래그해 루트 위치를 조정합니다', fr: 'Cliquez sur la carte dans l’ordre pour créer des waypoints ; faites-les glisser pour ajuster l’itinéraire', de: 'Klicke der Reihe nach auf die Karte, um Wegpunkte zu setzen; ziehe Wegpunkte zur Feinabstimmung', es: 'Haz clic en el mapa en orden para crear waypoints; arrástralos para ajustar la ruta', it: 'Fai clic sulla mappa in sequenza per creare waypoint; trascinali per rifinire il percorso' },
  '適合 A 到 B；': { en: 'is for A-to-B routes;', ja: 'はAからB向き、', ko: '는 A에서 B까지;', fr: 'convient aux itinéraires A vers B ;', de: 'ist für A-nach-B-Routen;', es: 'sirve para rutas de A a B;', it: 'è per percorsi da A a B;' },
  '會自動折返；': { en: 'automatically returns;', ja: 'は自動で往復、', ko: '는 자동으로 왕복;', fr: 'revient automatiquement ;', de: 'kehrt automatisch zurück;', es: 'regresa automáticamente;', it: 'torna automaticamente;' },
  '會尋找回到起點的替代路線': { en: 'finds an alternate route back to the start', ja: 'は起点へ戻る代替ルートを探します', ko: '는 출발점으로 돌아가는 대체 루트를 찾습니다', fr: 'trouve un itinéraire alternatif vers le départ', de: 'findet eine Alternativroute zurück zum Start', es: 'busca una ruta alternativa de regreso al inicio', it: 'trova un percorso alternativo per tornare alla partenza' },
  '若出現多條候選路線，可點選候選卡或地圖上的軌跡切換主路線': { en: 'If multiple options appear, choose an option card or map track to switch the main route', ja: '複数候補が出た場合は、候補カードまたは地図上の軌跡を選んで主ルートを切り替えます', ko: '여러 후보 루트가 나오면 후보 카드나 지도 트랙을 선택해 주 루트를 전환하세요', fr: 'Si plusieurs options apparaissent, choisissez une carte ou une trace sur la carte pour changer l’itinéraire principal', de: 'Bei mehreren Optionen wähle eine Optionskarte oder Kartenroute, um die Hauptroute zu wechseln', es: 'Si aparecen varias opciones, elige una tarjeta o traza del mapa para cambiar la ruta principal', it: 'Se appaiono più opzioni, scegli una scheda o traccia sulla mappa per cambiare il percorso principale' },
  '天氣資料說明': { en: 'Weather data notes', ja: '天気データの注意', ko: '날씨 데이터 안내', fr: 'Notes météo', de: 'Hinweise zu Wetterdaten', es: 'Notas sobre el tiempo', it: 'Note dati meteo' },
  '短期預報優先參考 Open-Meteo；需要比對模式時可切換 Windy 模型': { en: 'Use Open-Meteo as the primary short-range forecast; switch Windy models when comparing forecasts', ja: '短期予報はOpen-Meteoを優先し、比較が必要な場合はWindyモデルを切り替えます', ko: '단기 예보는 Open-Meteo를 우선 참고하고, 비교가 필요하면 Windy 모델을 전환하세요', fr: 'Pour le court terme, privilégiez Open-Meteo ; changez de modèle Windy pour comparer', de: 'Für Kurzfristprognosen primär Open-Meteo nutzen; Windy-Modelle zum Vergleich wechseln', es: 'Usa Open-Meteo como referencia principal a corto plazo; cambia modelos Windy para comparar', it: 'Per il breve termine usa Open-Meteo; cambia modello Windy per confrontare' },
  '天氣卡顯示的是航點附近資料，山區微地形與稜線風仍需現地判斷': { en: 'Weather cards show data near each waypoint; mountain microterrain and ridge winds still require field judgment', ja: '天気カードは各ウェイポイント付近のデータです。山岳の微地形や稜線風は現地判断が必要です', ko: '날씨 카드는 각 웨이포인트 주변 데이터이며, 산악 미세지형과 능선 바람은 현장 판단이 필요합니다', fr: 'Les cartes météo montrent les données près des waypoints ; microrelief et vents de crête exigent un jugement sur place', de: 'Wetterkarten zeigen Daten nahe der Wegpunkte; Mikrogelände und Gratwind erfordern weiterhin Beurteilung vor Ort', es: 'Las tarjetas muestran datos cerca de cada waypoint; el microrelieve y viento de cresta requieren juicio en terreno', it: 'Le schede mostrano dati vicino ai waypoint; microterreno e vento di cresta richiedono valutazione sul posto' },
  '出發前建議重整資料，並留意降雨、體感溫度、陣風與雷雨指標': { en: 'Refresh data before departure and watch rain, feels-like temperature, gusts, and thunderstorm indicators', ja: '出発前にデータを更新し、雨、体感温度、突風、雷雨指標に注意してください', ko: '출발 전 데이터를 새로고침하고 비, 체감 온도, 돌풍, 뇌우 지표를 확인하세요', fr: 'Actualisez avant le départ et surveillez pluie, ressenti, rafales et orages', de: 'Vor dem Aufbruch Daten aktualisieren und Regen, Gefühlttemperatur, Böen und Gewitter beachten', es: 'Actualiza antes de salir y vigila lluvia, sensación térmica, rachas y tormentas', it: 'Aggiorna prima della partenza e controlla pioggia, percepita, raffiche e temporali' },
  '估時小提醒': { en: 'Estimated time notes', ja: '所要時間のメモ', ko: '예상 시간 참고', fr: 'Notes sur le temps estimé', de: 'Hinweise zur geschätzten Zeit', es: 'Notas de tiempo estimado', it: 'Note sul tempo stimato' },
  '配速估算會受到坡度、距離、負重、休息與疲勞設定影響': { en: 'Pace estimates are affected by grade, distance, pack weight, rest, and fatigue settings', ja: 'ペース推定は勾配、距離、荷重、休憩、疲労設定の影響を受けます', ko: '페이스 추정은 경사, 거리, 배낭 무게, 휴식, 피로 설정의 영향을 받습니다', fr: 'L’estimation dépend de la pente, distance, charge, pauses et fatigue', de: 'Die Schätzung hängt von Steigung, Distanz, Rucksackgewicht, Pausen und Ermüdung ab', es: 'La estimación depende de pendiente, distancia, carga, descansos y fatiga', it: 'La stima dipende da pendenza, distanza, carico, pause e fatica' },
  '匯入自己的 GPX/KML 並填入實際耗時，可建立更貼近個人體感的校正倍率': { en: 'Import your own GPX/KML and enter actual elapsed time to build a more personal calibration factor', ja: '自分のGPX/KMLを読み込み実際の所要時間を入力すると、体感に近い補正倍率を作成できます', ko: '자신의 GPX/KML을 가져와 실제 소요 시간을 입력하면 개인 체감에 가까운 보정 배율을 만들 수 있습니다', fr: 'Importez vos GPX/KML et saisissez le temps réel pour créer un facteur de calibration personnel', de: 'Importiere eigene GPX/KML und reale Zeiten, um einen persönlichen Kalibrierfaktor zu erstellen', es: 'Importa tus GPX/KML e introduce tiempos reales para crear un factor de calibración personal', it: 'Importa GPX/KML personali e inserisci il tempo reale per creare un fattore di calibrazione' },
  '估時適合做行程規劃基準；困難地形、摸黑、濕滑路況請預留額外時間': { en: 'Use estimates as a planning baseline; allow extra time for difficult terrain, darkness, or wet/slippery conditions', ja: '所要時間は計画の目安です。難地形、夜間、濡れた滑りやすい道では余裕を見てください', ko: '예상 시간은 계획 기준입니다. 어려운 지형, 야간, 젖거나 미끄러운 길은 여유 시간을 두세요', fr: 'Servez-vous-en comme base ; prévoyez plus de temps pour terrain difficile, nuit ou sol humide/glissant', de: 'Als Planungsbasis nutzen; für schwieriges Gelände, Dunkelheit oder nasse/rutschige Wege mehr Zeit einplanen', es: 'Úsalo como base de planificación; añade margen en terreno difícil, noche o suelo mojado/resbaladizo', it: 'Usale come base; aggiungi margine per terreno difficile, buio o fondo bagnato/scivoloso' },
  '離線地圖包提醒': { en: 'Offline map pack notes', ja: 'オフライン地図パックの注意', ko: '오프라인 지도 팩 참고', fr: 'Notes sur les packs hors ligne', de: 'Hinweise zu Offline-Kartenpaketen', es: 'Notas de paquetes offline', it: 'Note pacchetti offline' },
  '.melmap 可保存路線、航點、目前圖層圖磚與部分個人偏好': { en: '.melmap can save the route, waypoints, current layer tiles, and some personal preferences', ja: '.melmapはルート、ウェイポイント、現在レイヤーのタイル、一部の個人設定を保存できます', ko: '.melmap은 루트, 웨이포인트, 현재 레이어 타일 및 일부 개인 설정을 저장할 수 있습니다', fr: '.melmap peut enregistrer itinéraire, waypoints, tuiles de la couche actuelle et certaines préférences', de: '.melmap speichert Route, Wegpunkte, aktuelle Layer-Kacheln und einige persönliche Einstellungen', es: '.melmap guarda ruta, waypoints, teselas de la capa actual y algunas preferencias', it: '.melmap salva percorso, waypoint, tile del layer corrente e alcune preferenze' },
  '離線圖磚只會包含匯出當下選取的範圍與縮放層級': { en: 'Offline tiles only include the selected area and zoom levels at export time', ja: 'オフラインタイルは書き出し時に選択した範囲とズームレベルのみ含みます', ko: '오프라인 타일은 내보내기 시 선택한 범위와 확대 수준만 포함합니다', fr: 'Les tuiles hors ligne ne couvrent que la zone et les niveaux de zoom sélectionnés à l’export', de: 'Offline-Kacheln enthalten nur den beim Export gewählten Bereich und Zoomstufen', es: 'Las teselas offline solo incluyen el área y niveles de zoom seleccionados al exportar', it: 'Le tile offline includono solo area e livelli di zoom scelti all’esportazione' },
  '地圖包可能較大；出發前請先匯入測試，確認路線與圖層都能正常開啟': { en: 'Map packs may be large; import and test before departure to confirm the route and layers open correctly', ja: '地図パックは大きくなる場合があります。出発前に読み込んでルートとレイヤーを確認してください', ko: '지도 팩은 클 수 있습니다. 출발 전 가져와 테스트하여 루트와 레이어가 정상적으로 열리는지 확인하세요', fr: 'Les packs peuvent être volumineux ; importez et testez avant le départ', de: 'Kartenpakete können groß sein; vor dem Aufbruch importieren und Route/Layer prüfen', es: 'Los paquetes pueden ser grandes; impórtalos y pruébalos antes de salir', it: 'I pacchetti possono essere grandi; importali e testali prima della partenza' },
  '使用者小提示': { en: 'User tips', ja: 'ユーザー向けヒント', ko: '사용자 팁', fr: 'Conseils utilisateur', de: 'Nutzertipps', es: 'Consejos de uso', it: 'Suggerimenti utente' },
  '快速複製': { en: 'Quick copy', ja: 'クイックコピー', ko: '빠른 복사', fr: 'Copie rapide', de: 'Schnell kopieren', es: 'Copia rápida', it: 'Copia rapida' },
  '點擊任何座標、GPS 游標或天氣卡中的經緯度，即可複製到剪貼簿': { en: 'Click any coordinate, GPS cursor, or latitude/longitude in a weather card to copy it to the clipboard', ja: '座標、GPSカーソル、天気カード内の緯度/経度をクリックするとクリップボードへコピーできます', ko: '좌표, GPS 커서 또는 날씨 카드의 위도/경도를 클릭하면 클립보드에 복사됩니다', fr: 'Cliquez sur une coordonnée, le curseur GPS ou une latitude/longitude de carte météo pour la copier', de: 'Klicke auf Koordinaten, den GPS-Cursor oder Breite/Länge in einer Wetterkarte, um sie zu kopieren', es: 'Haz clic en cualquier coordenada, cursor GPS o latitud/longitud de una tarjeta del tiempo para copiarla', it: 'Fai clic su coordinate, cursore GPS o latitudine/longitudine in una scheda meteo per copiarle' },
  '收起也能找點': { en: 'Search while collapsed', ja: '折りたたみ中も検索', ko: '접은 상태에서도 검색', fr: 'Recherche volet replié', de: 'Suche im eingeklappten Zustand', es: 'Buscar plegado', it: 'Cerca da chiuso' },
  '側欄收起時，點頂部標題仍可搜尋地點、切換運動或天氣模式': { en: 'When the sidebar is collapsed, tap the top title to search places or switch activity/weather mode', ja: 'サイドバーを折りたたんだ状態でも、上部タイトルから場所検索やアクティビティ/天気モード切替ができます', ko: '사이드바가 접힌 상태에서도 상단 제목을 눌러 장소 검색 또는 활동/날씨 모드를 전환할 수 있습니다', fr: 'Volet replié, touchez le titre supérieur pour chercher un lieu ou changer de mode activité/météo', de: 'Bei eingeklappter Seitenleiste über den oberen Titel Orte suchen oder Aktivitäts-/Wettermodus wechseln', es: 'Con la barra plegada, toca el título superior para buscar lugares o cambiar actividad/tiempo', it: 'Con la barra chiusa, tocca il titolo in alto per cercare luoghi o cambiare modalità attività/meteo' },
  '同步查看高度': { en: 'Sync elevation view', ja: '標高を同期表示', ko: '고도 보기 동기화', fr: 'Profil synchronisé', de: 'Höhenansicht synchronisieren', es: 'Vista de elevación sincronizada', it: 'Vista quota sincronizzata' },
  '拖曳高度圖游標可同步高亮地圖位置；雙擊高度圖可快速收放面板': { en: 'Drag the elevation cursor to highlight the matching map position; double-click the profile to collapse or expand the panel', ja: '標高グラフのカーソルをドラッグすると地図上の対応位置が強調表示され、ダブルクリックでパネルを開閉できます', ko: '고도 그래프 커서를 드래그하면 지도 위치가 함께 강조되고, 그래프를 두 번 클릭하면 패널을 접거나 펼칠 수 있습니다', fr: 'Faites glisser le curseur du profil pour surligner le point sur la carte ; double-cliquez pour replier/déployer le panneau', de: 'Ziehe den Höhenprofil-Cursor, um die Kartenposition zu markieren; doppelklicke das Profil, um das Panel ein- oder auszuklappen', es: 'Arrastra el cursor del perfil para resaltar el punto en el mapa; doble clic para plegar o desplegar el panel', it: 'Trascina il cursore del profilo per evidenziare il punto sulla mappa; doppio clic per chiudere o aprire il pannello' },
  '快速編輯航點': { en: 'Quick waypoint edits', ja: 'ウェイポイントを素早く編集', ko: '웨이포인트 빠른 편집', fr: 'Édition rapide des waypoints', de: 'Wegpunkte schnell bearbeiten', es: 'Edición rápida de waypoints', it: 'Modifica rapida waypoint' },
  '雙擊側欄或表頭的': { en: 'Double-click the sidebar or table-header', ja: 'サイドバーまたは表ヘッダーの', ko: '사이드바 또는 표 머리글의', fr: 'Double-cliquez le', de: 'Doppelklicke in Seitenleiste oder Tabellenkopf auf', es: 'Doble clic en el', it: 'Fai doppio clic sul' },
  '名稱': { en: 'name', ja: '名前', ko: '이름', fr: 'nom', de: 'Name', es: 'nombre', it: 'nome' },
  '可改名；長按或右鍵地圖航點可拖曳微調': { en: 'to rename it; long-press or right-click a map waypoint to drag and fine-tune it', ja: 'を変更できます。地図上のウェイポイントは長押しまたは右クリックでドラッグ調整できます', ko: '을 변경할 수 있고, 지도 웨이포인트를 길게 누르거나 우클릭하면 드래그해 조정할 수 있습니다', fr: 'pour le renommer ; appui long ou clic droit sur un waypoint pour le déplacer', de: 'um ihn umzubenennen; Wegpunkt auf der Karte lang drücken oder rechtsklicken und fein verschieben', es: 'para renombrarlo; mantén pulsado o haz clic derecho en un waypoint para arrastrarlo y ajustarlo', it: 'per rinominarlo; pressione lunga o clic destro su un waypoint per trascinarlo e regolarlo' },
  '重疊層級切換': { en: 'Overlap layer switching', ja: '重なり順の切り替え', ko: '겹침 레이어 전환', fr: 'Changer les couches superposées', de: 'Überlappende Ebenen wechseln', es: 'Cambiar capas superpuestas', it: 'Cambio livelli sovrapposti' },
  '重疊軌跡可雙擊軌跡輪換上下層；重疊航點可雙擊航點切換顯示層級，已選取時再點一次也會輪換；長按或右鍵航點只會拖曳微調': { en: 'For overlapping tracks, double-click the track to rotate the visible layer; for overlapping waypoints, double-click the waypoint to switch the visible layer, or click it again when already selected; long-press or right-click only drags and fine-tunes the waypoint', ja: '重なった軌跡は軌跡をダブルクリックすると表示レイヤーを切り替えます。重なったウェイポイントはダブルクリックで表示レイヤーを切り替え、選択済みならもう一度クリックしても切り替わります。長押しまたは右クリックはドラッグ調整だけに使います', ko: '겹친 트랙은 트랙을 두 번 클릭해 보이는 레이어를 순환합니다. 겹친 웨이포인트는 두 번 클릭해 표시 레이어를 바꾸고, 이미 선택된 상태에서는 다시 클릭해도 순환합니다. 길게 누르기나 우클릭은 웨이포인트 드래그 조정에만 사용됩니다', fr: 'Pour les traces superposées, double-cliquez la trace pour faire tourner la couche visible ; pour les waypoints superposés, double-cliquez le waypoint, ou cliquez-le encore s’il est déjà sélectionné ; l’appui long ou le clic droit ne sert qu’au déplacement fin', de: 'Bei überlappenden Tracks per Doppelklick auf den Track die sichtbare Ebene wechseln; bei überlappenden Wegpunkten per Doppelklick wechseln, oder erneut klicken, wenn er schon ausgewählt ist; Langdruck oder Rechtsklick dient nur zum Ziehen und Feinjustieren', es: 'En trazas superpuestas, haz doble clic en la traza para rotar la capa visible; en waypoints superpuestos, haz doble clic en el waypoint, o vuelve a hacer clic si ya está seleccionado; mantener pulsado o clic derecho solo arrastra y ajusta el waypoint', it: 'Per tracce sovrapposte, fai doppio clic sulla traccia per ruotare il livello visibile; per waypoint sovrapposti, fai doppio clic sul waypoint, oppure cliccalo di nuovo se è già selezionato; pressione lunga o clic destro servono solo a trascinare e regolare' },
  '天氣卡操作': { en: 'Weather card controls', ja: '天気カード操作', ko: '날씨 카드 조작', fr: 'Commandes des cartes météo', de: 'Wetterkarten steuern', es: 'Controles de tarjetas del tiempo', it: 'Comandi schede meteo' },
  '大格可點天氣圖示或下滑關閉、點空白處縮小，且只操作目前卡片；小格可點資訊展開、點圖示關閉，會依集體設定連動；再次開啟會記住大格或小格': { en: 'Full cards close from the weather icon or swipe down, shrink from blank space, and affect only the current card; compact cards expand from the info area, close from the icon, follow bulk settings, and reopen at the remembered size', ja: '大きなカードは天気アイコンまたは下スワイプで閉じ、空白部分で小さくなり、現在のカードだけに作用します。小さなカードは情報部分で展開、アイコンで閉じ、一括設定に連動し、再表示時は前回の大きさを記憶します', ko: '큰 카드는 날씨 아이콘이나 아래로 스와이프해서 닫고, 빈 공간을 누르면 작아지며 현재 카드에만 적용됩니다. 작은 카드는 정보 영역을 눌러 펼치고 아이콘으로 닫으며, 일괄 설정을 따르고 다시 열 때 이전 크기를 기억합니다', fr: 'Les grandes cartes se ferment par l’icône météo ou un balayage vers le bas, se réduisent via l’espace vide et n’agissent que sur la carte courante ; les cartes compactes s’ouvrent via les infos, se ferment par l’icône, suivent les réglages groupés et mémorisent leur taille', de: 'Große Karten schließen über das Wettersymbol oder Wischen nach unten, verkleinern sich über Leerfläche und betreffen nur die aktuelle Karte; kompakte Karten öffnen über den Infobereich, schließen über das Symbol, folgen den Sammelaktionen und merken sich ihre Größe', es: 'Las tarjetas grandes se cierran con el icono del tiempo o deslizando abajo, se reducen tocando espacio vacío y solo afectan a la tarjeta actual; las compactas se abren desde la información, se cierran con el icono, siguen los ajustes en lote y recuerdan su tamaño', it: 'Le schede grandi si chiudono dall’icona meteo o scorrendo verso il basso, si riducono toccando lo spazio vuoto e agiscono solo sulla scheda corrente; le compatte si aprono dai dati, si chiudono dall’icona, seguono le impostazioni di gruppo e ricordano la dimensione' },
  '批次天氣卡': { en: 'Batch weather cards', ja: '天気カードの一括操作', ko: '날씨 카드 일괄 작업', fr: 'Cartes météo en lot', de: 'Wetterkarten gesammelt steuern', es: 'Tarjetas del tiempo en lote', it: 'Schede meteo in gruppo' },
  '在「副航點設置」勾選連動對象後，收合、展開或關閉會套用到整組天氣卡': { en: 'After choosing linked targets in “Secondary waypoint settings”, collapse, expand, or close applies to the whole weather-card group', ja: '「副ウェイポイント設定」で連動対象を選ぶと、折りたたみ、展開、閉じる操作が天気カード全体に適用されます', ko: '“보조 웨이포인트 설정”에서 연동 대상을 선택하면 접기, 펼치기, 닫기가 날씨 카드 그룹 전체에 적용됩니다', fr: 'Après avoir choisi les cibles liées dans « Réglages des waypoints secondaires », replier, déployer ou fermer agit sur tout le groupe météo', de: 'Nach Auswahl gekoppelter Ziele in „Neben-Wegpunkt-Einstellungen“ gilt Einklappen, Ausklappen oder Schließen für die ganze Wetterkartengruppe', es: 'Tras elegir objetivos vinculados en “Ajustes de waypoints secundarios”, plegar, desplegar o cerrar se aplica a todo el grupo', it: 'Dopo aver scelto i target in “Impostazioni waypoint secondari”, chiudi, apri o minimizza tutto il gruppo meteo' },
  '拖曳刪除與取消': { en: 'Drag to delete or cancel', ja: 'ドラッグで削除・キャンセル', ko: '드래그 삭제/취소', fr: 'Glisser pour supprimer ou annuler', de: 'Ziehen zum Löschen oder Abbrechen', es: 'Arrastrar para borrar o cancelar', it: 'Trascina per eliminare o annullare' },
  '地圖航點、側欄與表格項目拖曳時會出現取消與移除區；拖到移除區刪除，拖到取消區取消本次拖曳；最愛項目拖出框外刪除，放回框內取消': { en: 'When dragging map waypoints, sidebar items, or table items, cancel and remove zones appear; drop on Remove to delete, or on Cancel to cancel this drag; drag favorite items outside the box to delete them, or back inside to cancel', ja: '地図上のウェイポイント、サイドバー項目、表項目をドラッグすると、キャンセルと削除エリアが表示されます。削除エリアへ落とすと削除、キャンセルエリアへ落とすと今回のドラッグを取り消します。お気に入り項目は枠外へドラッグすると削除、枠内へ戻すとキャンセルします', ko: '지도 웨이포인트, 사이드바 항목, 표 항목을 드래그하면 취소와 제거 영역이 나타납니다. 제거 영역에 놓으면 삭제되고, 취소 영역에 놓으면 이번 드래그가 취소됩니다. 즐겨찾기 항목은 상자 밖으로 드래그하면 삭제되고, 안으로 되돌리면 취소됩니다', fr: 'Quand vous faites glisser un waypoint de carte, un élément du volet ou du tableau, des zones Annuler et Supprimer apparaissent ; déposez sur Supprimer pour effacer, ou sur Annuler pour annuler ce glisser ; sortez un favori du cadre pour le supprimer, ou remettez-le dedans pour annuler', de: 'Beim Ziehen von Karten-Wegpunkten sowie Seitenleisten- oder Tabelleneinträgen erscheinen Bereiche für Abbrechen und Entfernen; auf Entfernen ablegen löscht, auf Abbrechen legt den aktuellen Ziehvorgang zurück; Favoriten außerhalb des Rahmens ziehen löscht sie, zurück im Rahmen bricht ab', es: 'Al arrastrar waypoints del mapa, elementos de la barra o de la tabla aparecen zonas de cancelar y quitar; suelta en Quitar para borrar, o en Cancelar para cancelar este arrastre; arrastra favoritos fuera del cuadro para borrarlos, o devuélvelos dentro para cancelar', it: 'Quando trascini waypoint della mappa, elementi laterali o della tabella compaiono le zone Annulla e Rimuovi; rilascia su Rimuovi per eliminare, o su Annulla per annullare il trascinamento; trascina i preferiti fuori dal riquadro per eliminarli, o riportali dentro per annullare' },
  '勾選全航點時將自動包含前兩項': { en: 'Selecting all waypoints also includes the first two options', ja: '全ウェイポイントを選ぶと前2項目も含まれます', ko: '모든 웨이포인트를 선택하면 앞의 두 항목도 포함됩니다', fr: 'Tous les waypoints inclut aussi les deux premières options', de: 'Alle Wegpunkte umfasst auch die ersten beiden Optionen', es: 'Todos los waypoints incluye también las dos primeras opciones', it: 'Tutti i waypoint include anche le prime due opzioni' },
  '勾選的天氣卡收縮為最小模式': { en: 'Minimize selected weather cards', ja: '選択した天気カードを最小化', ko: '선택한 날씨 카드 최소화', fr: 'Réduire les cartes météo sélectionnées', de: 'Ausgewählte Wetterkarten minimieren', es: 'Minimizar tarjetas seleccionadas', it: 'Riduci schede meteo selezionate' },
  '勾選的天氣卡切換詳細/精簡': { en: 'Toggle selected cards between full and compact', ja: '選択カードの詳細/簡易を切り替え', ko: '선택한 카드의 상세/간단 전환', fr: 'Basculer les cartes sélectionnées détail/compact', de: 'Ausgewählte Karten Detail/Kompakt umschalten', es: 'Cambiar seleccionadas entre detalle/compacto', it: 'Alterna selezionate tra dettaglio/compatto' },
  '並排卡片': { en: 'Tile cards', ja: 'カードを並べる', ko: '카드 나란히 보기', fr: 'Disposer les cartes', de: 'Karten nebeneinander', es: 'Mosaico de tarjetas', it: 'Affianca schede' },
  '取消並排': { en: 'Exit tiled view', ja: '並べ表示を終了', ko: '나란히 보기 닫기', fr: 'Quitter la mosaïque', de: 'Kachelansicht beenden', es: 'Salir del mosaico', it: 'Esci dalla vista affiancata' },
  '並排天氣卡': { en: 'Tiled weather cards', ja: '並べ表示の天気カード', ko: '나란히 배치된 날씨 카드', fr: 'Cartes météo disposées', de: 'Angeordnete Wetterkarten', es: 'Tarjetas del tiempo en mosaico', it: 'Schede meteo affiancate' },
  '並排天氣卡工具列': { en: 'Tiled weather cards toolbar', ja: '並べ表示の天気カードツールバー', ko: '나란히 배치된 날씨 카드 도구 모음', fr: 'Barre d’outils des cartes météo disposées', de: 'Symbolleiste der angeordneten Wetterkarten', es: 'Barra de herramientas de tarjetas en mosaico', it: 'Barra strumenti delle schede meteo affiancate' },
  '關閉並排': { en: 'Close tiled view', ja: '並べ表示を閉じる', ko: '나란히 보기 닫기', fr: 'Fermer la mosaïque', de: 'Kachelansicht schließen', es: 'Cerrar mosaico', it: 'Chiudi vista affiancata' },
  '全部天氣': { en: 'All weather', ja: 'すべて天気', ko: '전체 날씨', fr: 'Toute la météo', de: 'Alle Wetter', es: 'Todo el tiempo', it: 'Tutto meteo' },
  '全部集水區': { en: 'All catchment', ja: 'すべて集水域', ko: '전체 집수 구역', fr: 'Tous les bassins', de: 'Alle Einzugsgebiete', es: 'Todas las cuencas', it: 'Tutti i bacini' },
  '只看主航點': { en: 'Main waypoints only', ja: '主要ウェイポイントのみ', ko: '주요 웨이포인트만', fr: 'Waypoints principaux uniquement', de: 'Nur Hauptwegpunkte', es: 'Solo waypoints principales', it: 'Solo waypoint principali' },
  '顯示全部': { en: 'Show all', ja: 'すべて表示', ko: '모두 표시', fr: 'Tout afficher', de: 'Alle anzeigen', es: 'Mostrar todo', it: 'Mostra tutto' },
  '集水區預載': { en: 'Catchment preload', ja: '集水域の事前読み込み', ko: '집수 구역 미리 불러오기', fr: 'Préchargement des bassins', de: 'Einzugsgebiet vorladen', es: 'Precarga de cuencas', it: 'Precaricamento bacini' },
  '載入集水區與水文資訊': { en: 'Load catchment & hydrology data', ja: '集水域・水文データを読み込む', ko: '집수 구역 및 수문 정보 불러오기', fr: 'Charger les données de bassin et d’hydrologie', de: 'Einzugsgebiets- und Hydrologiedaten laden', es: 'Cargar datos de cuenca e hidrología', it: 'Carica dati bacino e idrologia' },
  '載入單點': { en: 'Load this point', ja: 'この地点のみ読み込む', ko: '이 지점만 불러오기', fr: 'Charger ce point', de: 'Diesen Punkt laden', es: 'Cargar este punto', it: 'Carica questo punto' },
  '載入全部': { en: 'Load all', ja: 'すべて読み込む', ko: '모두 불러오기', fr: 'Tout charger', de: 'Alle laden', es: 'Cargar todo', it: 'Carica tutto' },
  '點擊載入水文資訊': { en: 'Tap to load hydrology data', ja: 'タップして水文情報を読み込む', ko: '눌러서 수문 정보 불러오기', fr: 'Touchez pour charger l’hydrologie', de: 'Tippen, um Hydrologiedaten zu laden', es: 'Toca para cargar datos hidrológicos', it: 'Tocca per caricare i dati idrologici' },
  '點擊載入集水區資訊': { en: 'Tap to load catchment data', ja: 'タップして集水域情報を読み込む', ko: '눌러서 집수 구역 정보 불러오기', fr: 'Touchez pour charger le bassin versant', de: 'Tippen, um Einzugsgebietsdaten zu laden', es: 'Toca para cargar datos de cuenca', it: 'Tocca per caricare i dati del bacino' },
  '目前關閉集水區預載，此航點尚未載入水文與集水區資料。是否要立即載入？': { en: 'Catchment preload is off, so hydrology and catchment data for this waypoint have not been loaded yet. Load now?', ja: '集水域の事前読み込みがオフのため、このウェイポイントの水文・集水域データはまだ読み込まれていません。今すぐ読み込みますか？', ko: '집수 구역 미리 불러오기가 꺼져 있어 이 웨이포인트의 수문 및 집수 구역 데이터가 아직 로드되지 않았습니다. 지금 불러올까요?', fr: 'Le préchargement des bassins est désactivé ; les données hydrologiques et de bassin pour ce waypoint ne sont pas encore chargées. Charger maintenant ?', de: 'Das Vorladen von Einzugsgebieten ist deaktiviert, daher wurden Hydrologie- und Einzugsgebietsdaten für diesen Wegpunkt noch nicht geladen. Jetzt laden?', es: 'La precarga de cuencas está desactivada, por lo que aún no se cargaron los datos hidrológicos y de cuenca de este waypoint. ¿Cargar ahora?', it: 'Il precaricamento dei bacini è disattivato, quindi i dati idrologici e del bacino per questo waypoint non sono ancora caricati. Caricare ora?' },
  '目前關閉集水區預載，此位置尚未載入水文與集水區資料。是否要立即載入？': { en: 'Catchment preload is off, so hydrology and catchment data for this location have not been loaded yet. Load now?', ja: '集水域の事前読み込みがオフのため、この地点の水文・集水域データはまだ読み込まれていません。今すぐ読み込みますか？', ko: '집수 구역 미리 불러오기가 꺼져 있어 이 위치의 수문 및 집수 구역 데이터가 아직 로드되지 않았습니다. 지금 불러올까요?', fr: 'Le préchargement des bassins est désactivé ; les données hydrologiques et de bassin pour ce lieu ne sont pas encore chargées. Charger maintenant ?', de: 'Das Vorladen von Einzugsgebieten ist deaktiviert, daher wurden Hydrologie- und Einzugsgebietsdaten für diesen Ort noch nicht geladen. Jetzt laden?', es: 'La precarga de cuencas está desactivada, por lo que aún no se cargaron los datos hidrológicos y de cuenca de este punto. ¿Cargar ahora?', it: 'Il precaricamento dei bacini è disattivato, quindi i dati idrologici e del bacino per questo punto non sono ancora caricati. Caricare ora?' },
  '在地圖上顯示主航點的天氣圖示': { en: 'Show weather icons for main waypoints on the map', ja: '地図に主要ウェイポイントの天気アイコンを表示', ko: '지도에 주요 웨이포인트 날씨 아이콘 표시', fr: 'Afficher les icônes météo des waypoints principaux', de: 'Wettersymbole für Hauptwegpunkte auf der Karte anzeigen', es: 'Mostrar iconos del tiempo de waypoints principales', it: 'Mostra icone meteo dei waypoint principali' },
  '在地圖上顯示副航點的天氣圖示': { en: 'Show weather icons for secondary waypoints on the map', ja: '地図に副ウェイポイントの天気アイコンを表示', ko: '지도에 보조 웨이포인트 날씨 아이콘 표시', fr: 'Afficher les icônes météo des waypoints secondaires', de: 'Wettersymbole für Neben-Wegpunkte auf der Karte anzeigen', es: 'Mostrar iconos del tiempo de waypoints secundarios', it: 'Mostra icone meteo dei waypoint secondari' },
  '點擊航點高亮時，地圖自動移動讓該點顯示在中央': { en: 'When highlighting a waypoint, pan the map to center it', ja: 'ウェイポイントをハイライトしたとき地図を中央へ移動', ko: '웨이포인트 강조 시 지도가 해당 지점을 중앙에 맞춤', fr: 'Au surlignage d’un waypoint, recentrer la carte dessus', de: 'Beim Hervorheben eines Wegpunkts Karte darauf zentrieren', es: 'Al resaltar un waypoint, centrarlo en el mapa', it: 'Quando evidenzi un waypoint, centra la mappa' },
  '匯入僅含座標的檔案時,自動以 TSP 重新排序航點': { en: 'For coordinate-only imports, automatically reorder waypoints with TSP', ja: '座標のみのインポート時、TSPでウェイポイントを自動並べ替え', ko: '좌표만 있는 파일을 가져올 때 TSP로 웨이포인트 자동 정렬', fr: 'Pour les imports avec coordonnées seules, réordonner les waypoints par TSP', de: 'Bei Importen nur mit Koordinaten Wegpunkte automatisch per TSP sortieren', es: 'Para importaciones solo con coordenadas, reordenar waypoints con TSP', it: 'Per import con sole coordinate, riordina waypoint con TSP' },
  '匯入時,為沒有名稱的航點自動命名': { en: 'Automatically name unnamed waypoints on import', ja: 'インポート時に名前のないウェイポイントを自動命名', ko: '가져오기 시 이름 없는 웨이포인트 자동 이름 지정', fr: 'Nommer automatiquement les waypoints sans nom à l’import', de: 'Unbenannte Wegpunkte beim Import automatisch benennen', es: 'Nombrar automáticamente waypoints sin nombre al importar', it: 'Nomina automaticamente waypoint senza nome all’import' },
  '進度': { en: 'Progress', ja: '進捗', ko: '진행률', fr: 'Progression', de: 'Fortschritt', es: 'Progreso', it: 'Avanzamento' },
  '我愛星空至深，無懼黑夜。': STRINGS['quote.translation'],
  '問題回報': { en: 'Feedback', ja: 'フィードバック', ko: '피드백', fr: 'Retour', de: 'Feedback', es: 'Comentarios', it: 'Feedback' },
  '隱私政策': { en: 'Privacy policy', ja: 'プライバシーポリシー', ko: '개인정보 처리방침', fr: 'Politique de confidentialité', de: 'Datenschutzerklärung', es: 'Política de privacidad', it: 'Informativa privacy' },
  '使用人數': { en: 'Visitors', ja: '利用者数', ko: '사용자 수', fr: 'Visiteurs', de: 'Nutzende', es: 'Visitantes', it: 'Visitatori' },
  '匯入離線地圖包': { en: 'Import offline map pack', ja: 'オフライン地図パックをインポート', ko: '오프라인 지도 팩 가져오기', fr: 'Importer un pack de cartes hors ligne', de: 'Offline-Kartenpaket importieren', es: 'Importar paquete de mapas offline', it: 'Importa pacchetto mappe offline' },
  '我的最愛': { en: 'Favorites', ja: 'お気に入り', ko: '즐겨찾기', fr: 'Favoris', de: 'Favoriten', es: 'Favoritos', it: 'Preferiti' },
  '取消': { en: 'Cancel', ja: 'キャンセル', ko: '취소', fr: 'Annuler', de: 'Abbrechen', es: 'Cancelar', it: 'Annulla' },
  '匯出': { en: 'Export', ja: '書き出し', ko: '내보내기', fr: 'Exporter', de: 'Exportieren', es: 'Exportar', it: 'Esporta' },
  '套用': { en: 'Apply', ja: '適用', ko: '적용', fr: 'Appliquer', de: 'Anwenden', es: 'Aplicar', it: 'Applica' },
  '關閉': { en: 'Close', ja: '閉じる', ko: '닫기', fr: 'Fermer', de: 'Schließen', es: 'Cerrar', it: 'Chiudi' },
  '點擊': { en: 'Click', ja: 'クリックして', ko: '클릭해', fr: 'Cliquez sur', de: 'Klicke auf', es: 'Haz clic en', it: 'Fai clic su' },
  '更新天氣': { en: 'Update weather', ja: '天気を更新', ko: '날씨 업데이트', fr: 'Mettre à jour la météo', de: 'Wetter aktualisieren', es: 'Actualizar tiempo', it: 'Aggiorna meteo' },
  '取得天氣中…': { en: 'Fetching weather…', ja: '天気を取得中…', ko: '날씨를 가져오는 중…', fr: 'Météo en cours…', de: 'Wetter wird abgerufen…', es: 'Obteniendo tiempo…', it: 'Recupero meteo…' },
  '取得失敗': { en: 'Fetch failed', ja: '取得に失敗', ko: '가져오기 실패', fr: 'Échec', de: 'Abruf fehlgeschlagen', es: 'Error al obtener', it: 'Recupero non riuscito' },
  '天氣': { en: 'Weather', ja: '天気', ko: '날씨', fr: 'Météo', de: 'Wetter', es: 'Tiempo', it: 'Meteo' },
  '垂直軌跡圖': { en: 'Elevation', ja: '高度プロファイル', ko: '고도 프로필', fr: 'Altitude', de: 'Höhenprofil', es: 'Altitud', it: 'Altitudine' },
  '詳細天氣': { en: 'Weather', ja: '詳細天気', ko: '상세 날씨', fr: 'Météo', de: 'Wetter', es: 'Tiempo', it: 'Meteo' },
  '完整列表': { en: 'Full list', ja: '一覧', ko: '전체 목록', fr: 'Liste complète', de: 'Vollständige Liste', es: 'Lista completa', it: 'Elenco completo' },
  '天氣資訊完整列表': { en: 'Weather full list', ja: '天気情報一覧', ko: '날씨 정보 전체 목록', fr: 'Liste météo complète', de: 'Vollständige Wetterliste', es: 'Lista meteorológica completa', it: 'Elenco meteo completo' },
  '集水區完整列表': { en: 'Catchment full list', ja: '集水域一覧', ko: '집수역 전체 목록', fr: 'Liste complète des bassins versants', de: 'Vollständige Einzugsgebietsliste', es: 'Lista completa de cuencas', it: 'Elenco completo dei bacini' },
  '功能選單': { en: 'Features', ja: '機能メニュー', ko: '기능 메뉴', fr: 'Fonctionnalités', de: 'Funktionen', es: 'Funciones', it: 'Funzioni' },
  '收回功能選單': { en: 'Collapse features', ja: 'メニューを閉じる', ko: '메뉴 닫기', fr: 'Fermer le menu', de: 'Menü schließen', es: 'Cerrar menú', it: 'Chiudi menu' },
  '量測工具': { en: 'Measure tools', ja: '計測ツール', ko: '측정 도구', fr: 'Outils de mesure', de: 'Messwerkzeuge', es: 'Herramientas de medición', it: 'Strumenti di misura' },
  '軌跡量測': { en: 'Track segment', ja: 'トラック区間', ko: '트랙 구간', fr: 'Segment', de: 'Streckenabschnitt', es: 'Segmento', it: 'Segmento' },
  '距離／面積': { en: 'Distance / Area', ja: '距離／面積', ko: '거리 / 면적', fr: 'Distance / Aire', de: 'Distanz / Fläche', es: 'Distancia / Área', it: 'Distanza / Area' },
  '關閉量測': { en: 'Close measurement', ja: '計測を閉じる', ko: '측정 닫기', fr: 'Fermer la mesure', de: 'Messung schließen', es: 'Cerrar medición', it: 'Chiudi misura' },
  '點擊軌跡上兩點以量測區間距離與爬升下降': { en: 'Tap two points on the track to measure segment distance and ascent/descent', ja: 'トラック上の2点をタップして区間距離と登り／下りを計測', ko: '트랙 위 두 지점을 눌러 구간 거리와 오르내림을 측정', fr: 'Touchez deux points du tracé pour mesurer la distance et le dénivelé', de: 'Zwei Punkte auf der Strecke antippen, um Distanz und Auf-/Abstieg zu messen', es: 'Toca dos puntos de la ruta para medir distancia y desnivel', it: 'Tocca due punti sul tracciato per misurare distanza e dislivello' },
  '依序點擊地圖任意點，計算直線距離與包圍面積': { en: 'Tap points on the map in order to measure straight-line distance and enclosed area', ja: '地図上の点を順にタップして直線距離と面積を計測', ko: '지도의 지점을 순서대로 눌러 직선 거리와 면적을 측정', fr: 'Touchez des points dans l’ordre pour mesurer la distance et l’aire', de: 'Punkte der Reihe nach antippen, um Luftlinie und Fläche zu messen', es: 'Toca puntos en orden para medir distancia en línea recta y área', it: 'Tocca i punti in ordine per misurare distanza in linea retta e area' },
  '沿軌跡距離': { en: 'Along-track distance', ja: 'トラック沿い距離', ko: '트랙 거리', fr: 'Distance le long du tracé', de: 'Distanz entlang der Strecke', es: 'Distancia sobre la ruta', it: 'Distanza lungo il tracciato' },
  '直線距離': { en: 'Straight-line distance', ja: '直線距離', ko: '직선 거리', fr: 'Distance à vol d’oiseau', de: 'Luftlinie', es: 'Distancia recta', it: 'Distanza in linea retta' },
  '爬升': { en: 'Ascent', ja: '登り', ko: '오르막', fr: 'Montée', de: 'Anstieg', es: 'Ascenso', it: 'Salita' },
  '下降': { en: 'Descent', ja: '下り', ko: '내리막', fr: 'Descente', de: 'Abstieg', es: 'Descenso', it: 'Discesa' },
  '點數': { en: 'Points', ja: '点数', ko: '지점 수', fr: 'Points', de: 'Punkte', es: 'Puntos', it: 'Punti' },
  '直線總長': { en: 'Total length', ja: '合計距離', ko: '총 길이', fr: 'Longueur totale', de: 'Gesamtlänge', es: 'Longitud total', it: 'Lunghezza totale' },
  '包圍面積': { en: 'Enclosed area', ja: '囲まれた面積', ko: '둘러싼 면적', fr: 'Aire délimitée', de: 'Umschlossene Fläche', es: 'Área encerrada', it: 'Area racchiusa' },
  '提示': { en: 'Hint', ja: 'ヒント', ko: '힌트', fr: 'Indice', de: 'Hinweis', es: 'Sugerencia', it: 'Suggerimento' },
  '再點一下第二點': { en: 'Tap a second point', ja: '2点目をタップ', ko: '두 번째 지점을 누르세요', fr: 'Touchez un second point', de: 'Zweiten Punkt antippen', es: 'Toca un segundo punto', it: 'Tocca un secondo punto' },
  '先規劃路線再量測軌跡': { en: 'Plan a route first to measure the track', ja: '先にルートを計画してからトラックを計測', ko: '먼저 경로를 계획한 뒤 트랙을 측정하세요', fr: 'Planifiez d’abord un itinéraire pour mesurer le tracé', de: 'Zuerst eine Route planen, um die Strecke zu messen', es: 'Planifica una ruta primero para medir el track', it: 'Pianifica prima un percorso per misurare il tracciato' },
  '集水區': { en: 'Catchment', ja: '集水域', ko: '집수 구역', fr: 'Bassin versant', de: 'Einzugsgebiet', es: 'Cuenca', it: 'Bacino' },
  '點擊地圖任意點，繪製該處集水區範圍': { en: 'Tap any point on the map to delineate its catchment area', ja: '地図上の任意の点をタップして集水域を描画', ko: '지도의 아무 지점이나 눌러 집수 구역을 표시', fr: 'Touchez un point de la carte pour tracer son bassin versant', de: 'Beliebigen Kartenpunkt antippen, um das Einzugsgebiet zu zeichnen', es: 'Toca cualquier punto del mapa para trazar su cuenca', it: 'Tocca un punto qualsiasi della mappa per tracciare il bacino' },
  '計算集水區中…': { en: 'Computing catchment…', ja: '集水域を計算中…', ko: '집수 구역 계산 중…', fr: 'Calcul du bassin versant…', de: 'Einzugsgebiet wird berechnet…', es: 'Calculando la cuenca…', it: 'Calcolo del bacino…' },
  '此處為大面積平地，無法判定集水方向': { en: 'This spot is a large flat area — no drainage direction to trace', ja: 'ここは広い平地のため、集水方向を判定できません', ko: '이곳은 넓은 평지여서 집수 방향을 판정할 수 없습니다', fr: 'Zone plane étendue — impossible de déterminer l’écoulement', de: 'Große Ebene – keine Fließrichtung bestimmbar', es: 'Zona llana extensa: no se puede determinar el drenaje', it: 'Ampia zona pianeggiante: impossibile determinare il deflusso' },
  '海拔資料取得失敗，請稍後再試': { en: 'Failed to fetch elevation data, try again later', ja: '標高データの取得に失敗しました。後でお試しください', ko: '고도 데이터를 가져오지 못했습니다. 나중에 다시 시도하세요', fr: 'Échec de récupération des données d’altitude, réessayez plus tard', de: 'Höhendaten konnten nicht geladen werden, später erneut versuchen', es: 'No se pudieron obtener los datos de altitud, inténtalo más tarde', it: 'Impossibile recuperare i dati di quota, riprova più tardi' },
  '此處集水範圍過小': { en: 'Catchment here is too small to show', ja: 'ここの集水域は小さすぎます', ko: '이곳의 집수 구역이 너무 작습니다', fr: 'Bassin versant trop petit à cet endroit', de: 'Einzugsgebiet hier zu klein', es: 'La cuenca aquí es demasiado pequeña', it: 'Bacino troppo piccolo qui' },
  '集水區面積': { en: 'Catchment area', ja: '集水面積', ko: '집수 면적', fr: 'Surface du bassin', de: 'Einzugsfläche', es: 'Área de cuenca', it: 'Area del bacino' },
  '出水口海拔': { en: 'Outlet elevation', ja: '流出口の標高', ko: '유출구 고도', fr: 'Altitude de l’exutoire', de: 'Auslasshöhe', es: 'Altitud del desagüe', it: 'Quota dello sbocco' },
  '集水區可能延伸至分析範圍外': { en: 'Catchment may extend beyond the analyzed area', ja: '集水域は解析範囲外まで広がる可能性があります', ko: '집수 구역이 분석 범위를 넘어설 수 있습니다', fr: 'Le bassin peut s’étendre au-delà de la zone analysée', de: 'Einzugsgebiet reicht evtl. über den analysierten Bereich hinaus', es: 'La cuenca puede extenderse más allá del área analizada', it: 'Il bacino può estendersi oltre l’area analizzata' },
  '集水區為近似值（來自已快取地形）': { en: 'Catchment is approximate (from cached terrain)', ja: '集水域は近似値です（キャッシュ地形から）', ko: '집수 구역은 근사값입니다 (캐시된 지형 기반)', fr: 'Bassin approximatif (terrain en cache)', de: 'Einzugsgebiet ist Näherung (aus zwischengespeichertem Gelände)', es: 'Cuenca aproximada (terreno en caché)', it: 'Bacino approssimativo (terreno in cache)' },
  '繪圖板': { en: 'Drawing board', ja: 'お絵かきボード', ko: '드로잉 보드', fr: 'Tableau de dessin', de: 'Zeichenbrett', es: 'Pizarra de dibujo', it: 'Lavagna di disegno' },
  '關閉繪圖板': { en: 'Close drawing board', ja: 'お絵かきボードを閉じる', ko: '드로잉 보드 닫기', fr: 'Fermer le tableau de dessin', de: 'Zeichenbrett schließen', es: 'Cerrar la pizarra', it: 'Chiudi la lavagna' },
  '在下方畫出想跑的形狀，將在當前位置附近規劃最接近該形狀的 O繞跑步路線': { en: 'Draw the shape you want to run below — a loop running route matching it will be planned near your current location', ja: '走りたい形を下に描くと、現在地付近でその形に最も近い周回ランニングルートを計画します', ko: '아래에 달리고 싶은 모양을 그리면 현재 위치 근처에 그 모양과 가장 가까운 순환 러닝 경로를 계획합니다', fr: 'Dessinez la forme à courir ci-dessous — une boucle de course s’en approchant sera planifiée près de votre position', de: 'Zeichnen Sie unten die gewünschte Lauf-Form — eine passende Runden-Laufroute wird nahe Ihrem Standort geplant', es: 'Dibuja abajo la forma que quieres correr: se planificará cerca de tu ubicación una ruta circular que se le parezca', it: 'Disegna qui sotto la forma da correre: verrà pianificato vicino alla tua posizione un percorso ad anello che la ricalca' },
  '預設形狀': { en: 'Preset shape', ja: 'プリセット形状', ko: '기본 모양', fr: 'Forme prédéfinie', de: 'Vordefinierte Form', es: 'Forma predefinida', it: 'Forma predefinita' },
  '自訂手繪': { en: 'Custom sketch', ja: 'カスタム手描き', ko: '사용자 지정 그리기', fr: 'Dessin libre', de: 'Freihandzeichnung', es: 'Dibujo libre', it: 'Disegno a mano libera' },
  '愛心': { en: 'Heart', ja: 'ハート', ko: '하트', fr: 'Cœur', de: 'Herz', es: 'Corazón', it: 'Cuore' },
  '星星': { en: 'Star', ja: '星', ko: '별', fr: 'Étoile', de: 'Stern', es: 'Estrella', it: 'Stella' },
  '月亮': { en: 'Moon', ja: '月', ko: '달', fr: 'Lune', de: 'Mond', es: 'Luna', it: 'Luna' },
  '太陽': { en: 'Sun', ja: '太陽', ko: '태양', fr: 'Soleil', de: 'Sonne', es: 'Sol', it: 'Sole' },
  '鑽石': { en: 'Diamond', ja: 'ダイヤモンド', ko: '다이아몬드', fr: 'Diamant', de: 'Diamant', es: 'Diamante', it: 'Diamante' },
  '梅花': { en: 'Plum blossom', ja: '梅の花', ko: '매화', fr: 'Fleur de prunier', de: 'Pflaumenblüte', es: 'Flor de ciruelo', it: 'Fiore di prugno' },
  '貓': { en: 'Cat', ja: '猫', ko: '고양이', fr: 'Chat', de: 'Katze', es: 'Gato', it: 'Gatto' },
  '狗': { en: 'Dog', ja: '犬', ko: '개', fr: 'Chien', de: 'Hund', es: 'Perro', it: 'Cane' },
  '鳥': { en: 'Bird', ja: '鳥', ko: '새', fr: 'Oiseau', de: 'Vogel', es: 'Pájaro', it: 'Uccello' },
  '魚': { en: 'Fish', ja: '魚', ko: '물고기', fr: 'Poisson', de: 'Fisch', es: 'Pez', it: 'Pesce' },
  '馬': { en: 'Horse', ja: '馬', ko: '말', fr: 'Cheval', de: 'Pferd', es: 'Caballo', it: 'Cavallo' },
  '蝴蝶': { en: 'Butterfly', ja: '蝶', ko: '나비', fr: 'Papillon', de: 'Schmetterling', es: 'Mariposa', it: 'Farfalla' },
  '目標距離': { en: 'Target distance', ja: '目標距離', ko: '목표 거리', fr: 'Distance cible', de: 'Zieldistanz', es: 'Distancia objetivo', it: 'Distanza obiettivo' },
  '產生路線': { en: 'Generate route', ja: 'ルートを生成', ko: '경로 생성', fr: 'Générer l’itinéraire', de: 'Route erzeugen', es: 'Generar ruta', it: 'Genera percorso' },
  '匯出 GPX': { en: 'Export GPX', ja: 'GPXを書き出す', ko: 'GPX 내보내기', fr: 'Exporter GPX', de: 'GPX exportieren', es: 'Exportar GPX', it: 'Esporta GPX' },
  '重複折返率': { en: 'Overlap ratio', ja: '重複区間率', ko: '중복 구간 비율', fr: 'Taux de chevauchement', de: 'Überlappungsrate', es: 'Tasa de solapamiento', it: 'Tasso di sovrapposizione' },
  '損失評分': { en: 'Objective score', ja: '目的関数スコア', ko: '목적 함수 점수', fr: 'Score objectif', de: 'Zielfunktionswert', es: 'Puntuación objetivo', it: 'Punteggio obiettivo' },
  '最佳方位': { en: 'Optimal rotation', ja: '最適方位角', ko: '최적 방위각', fr: 'Orientation optimale', de: 'Optimale Ausrichtung', es: 'Orientación óptima', it: 'Orientamento ottimale' },
  '起點位置': { en: 'Start position', ja: '開始位置', ko: '시작 위치', fr: 'Position de départ', de: 'Startposition', es: 'Posición de inicio', it: 'Posizione di partenza' },
  '迭代次數': { en: 'Iterations', ja: '反復回数', ko: '반복 횟수', fr: 'Itérations', de: 'Iterationen', es: 'Iteraciones', it: 'Iterazioni' },
  '持續迭代最佳解': { en: 'Continuously iterate optimal solution', ja: '最適解を継続反復', ko: '최적해 지속 반복', fr: 'Itérer en continu pour la solution optimale', de: 'Optimale Lösung kontinuierlich iterieren', es: 'Iterar continuamente la solución óptima', it: 'Itera continuamente per la soluzione optimale' },
  '已依路網拓撲持續迭代完成最佳解': { en: 'Continuous iteration complete with optimal topology solution', ja: 'トポロジー継続反復による最適解が完了しました', ko: '토폴로지 지속 반복 최적해 완료', fr: 'Itération continue terminée avec la solution optimale', de: 'Kontinuierliche Iteration mit optimaler Lösung abgeschlossen', es: 'Iteración continua completada con la solución óptima', it: 'Iterazione continua completata con la soluzione ottimale' },
  '轉為規劃路線': { en: 'Convert to planned route', ja: '計画ルートに変換', ko: '계획된 경로로 변환', fr: 'Convertir en itinéraire planifié', de: 'In geplante Route umwandeln', es: 'Convertir en ruta planificada', it: 'Converti in percorso pianificato' },
  '已依路網拓撲最佳化完成': { en: 'Road network topology optimization complete', ja: '道路網トポロジー最適化が完了しました', ko: '도로망 토폴로지 최적화 완료', fr: 'Optimisation de la topologie du réseau routier terminée', de: 'Straßennetz-Topologie-Optimierung abgeschlossen', es: 'Optimización de topología de red vial completada', it: 'Ottimizzazione topologia rete stradale completata' },
  '正在取得畫面路網並搜尋最高相似度起點...': { en: 'Fetching screen road network and searching for highest similarity start point...', ja: '画面内の道路網を取得し、最高類似度の起点を探しています...', ko: '화면 도로망을 가져와 최고 유사도 시작점을 찾는 중...', fr: 'Récupération du réseau routier et recherche du point de départ le plus similaire...', de: 'Lade Straßennetz und suche nach dem Startpunkt mit der höchsten Ähnlichkeit...', es: 'Obteniendo red vial y buscando el punto de inicio con mayor similitud...', it: 'Recupero della rete stradale e ricerca del punto di partenza con la massima somiglianza...' },
  '正在依路網拓撲最佳化幾何形狀...': { en: 'Optimizing geometric shape on road network...', ja: '道路網上で幾何形状を最適化中...', ko: '도로망에서 기하학적 모양 최적화 중...', fr: 'Optimisation de la forme géométrique sur le réseau...', de: 'Geometrische Form auf Straßennetz wird optimiert...', es: 'Optimizando la forma geométrica en la red vial...', it: 'Ottimizzazione della forma geometrica sulla rete...' },
  '繪圖板路線生成中': { en: 'Generating shape route', ja: '形状ルートを生成中', ko: '모양 경로 생성 중', fr: 'Génération de l’itinéraire de forme', de: 'Form-Route wird generiert', es: 'Generando ruta de forma', it: 'Generazione percorso da forma' },
  '繪圖板路線生成失敗': { en: 'Shape route generation failed', ja: '形状ルートの生成に失敗しました', ko: '모양 경로 생성 실패', fr: 'Échec de la génération de l’itinéraire', de: 'Generierung der Form-Route fehlgeschlagen', es: 'Error al generar la ruta de forma', it: 'Generazione del percorso da forma non riuscita' },
  '取得周邊路網圖資...': { en: 'Fetching local road network...', ja: '周辺の道路網を取得中...', ko: '주변 도로망 가져오는 중...', fr: 'Récupération du réseau routier...', de: 'Straßennetz wird geladen...', es: 'Obteniendo red vial local...', it: 'Recupero della rete stradale...' },
  '最佳化幾何形狀與方位...': { en: 'Optimizing geometry and orientation...', ja: '幾何形状と方位を最適化中...', ko: '기하학적 형태 및 방향 최적화 중...', fr: 'Optimisation de la géométrie et orientation...', de: 'Geometrie und Ausrichtung werden optimiert...', es: 'Optimizando geometría y orientación...', it: 'Ottimizzazione geometria e orientamento...' },
  '計算路網最佳解與校正...': { en: 'Calculating route solution and calibration...', ja: 'ルート最適解の計算と補正中...', ko: '경로 최적해 계산 및 보정 중...', fr: 'Calcul de la solution et étalonnage...', de: 'Routenoptimierung und Kalibrierung...', es: 'Calculando solución de ruta y calibrando...', it: 'Calcolo soluzione del percorso e calibrazione...' },
  '完成路線規劃': { en: 'Route planning completed', ja: 'ルート計画が完了しました', ko: '경로 계획 완료', fr: 'Planification d’itinéraire terminée', de: 'Routenplanung abgeschlossen', es: 'Planificación de ruta completada', it: 'Pianificazione del percorso completata' },
  '搜尋畫面最高相似度起點...': { en: 'Searching viewport for best start point...', ja: '画面内で最高類似度の起点を探索中...', ko: '화면에서 최고 유사도 시작점 찾는 중...', fr: 'Recherche du point de départ le plus similaire à l’écran...', de: 'Suche nach Startpunkt mit höchster Ähnlichkeit...', es: 'Buscando el punto de inicio con mayor similitud en pantalla...', it: 'Ricerca del miglior punto di partenza nella schermata...' },
  '最佳化旋轉方位': { en: 'Optimizing orientation', ja: '回転方位を最適化', ko: '회전 방향 최적화', fr: 'Optimisation de l’orientation', de: 'Ausrichtung wird optimiert', es: 'Optimizando orientación', it: 'Ottimizzazione orientamento' },
  '校正目標距離': { en: 'Calibrating target distance', ja: '目標距離を補正中', ko: '목표 거리 보정 중', fr: 'Étalonnage de la distance cible', de: 'Zieldistanz wird kalibriert', es: 'Calibrando distancia objetivo', it: 'Calibrazione distanza obiettivo' },
  '優化折角與貼合度': { en: 'Refining turns and fitting', ja: '曲がり角と適合度を最適化中', ko: '모서리 및 일치도 최적화 중', fr: 'Affinage des virages et de la conformité', de: 'Kurven und Passform werden verfeinert', es: 'Refinando giros y ajuste', it: 'Perfezionamento curve e aderenza' },
  '修剪折返路徑': { en: 'Trimming spurs', ja: '往復路を刈り込み中', ko: '왕복 경로 다듬는 중', fr: 'Élagage des antennes', de: 'Stichstraßen werden gekürzt', es: 'Recortando ramales', it: 'Rifilatura dei rami ciechi' },
  '微調目標里程...': { en: 'Fine-tuning target mileage...', ja: '目標距離を微調整中...', ko: '목표 거리 미세 조정 중...', fr: 'Ajustement précis du kilométrage...', de: 'Zielstrecke wird feinjustiert...', es: 'Ajustando kilometraje objetivo...', it: 'Regolazione fine del chilometraggio...' },
  '計算幾何相似度與偏差指標...': { en: 'Evaluating similarity and deviation...', ja: '幾何類似度と偏差指標を計算中...', ko: '기하학적 유사도 및 편차 지표 계산 중...', fr: 'Évaluation de la similarité et de l’écart...', de: 'Ähnlichkeit und Abweichung werden berechnet...', es: 'Evaluando similitud y desviación...', it: 'Valutazione della somiglianza e della deviazione...' },
  '求解形狀分層路網最佳解': { en: 'Solving the layered shape network...', ja: '階層形状ネットワークの最適解を計算中...', ko: '계층형 형상 도로망 최적해 계산 중...', fr: 'Résolution du réseau de forme en couches...', de: 'Geschichtetes Formnetz wird gelöst...', es: 'Resolviendo la red de forma por capas...', it: 'Risoluzione della rete di forma a livelli...' },
  '平均偏差': { en: 'Mean deviation', ja: '平均偏差', ko: '평균 편차', fr: 'Écart moyen', de: 'Mittlere Abweichung', es: 'Desviación media', it: 'Deviazione media' },
  '請先在繪圖板繪製形狀': { en: 'Draw a shape on the board first', ja: '先にボードに形を描いてください', ko: '먼저 보드에 모양을 그리세요', fr: 'Dessinez d’abord une forme sur le tableau', de: 'Zeichnen Sie zuerst eine Form auf das Brett', es: 'Dibuja primero una forma en la pizarra', it: 'Disegna prima una forma sulla lavagna' },
  '目標距離需在 1 到 50 公里之間': { en: 'Target distance must be between 1 and 50 km', ja: '目標距離は1〜50kmの範囲で指定してください', ko: '목표 거리는 1~50km 사이여야 합니다', fr: 'La distance cible doit être entre 1 et 50 km', de: 'Die Zieldistanz muss zwischen 1 und 50 km liegen', es: 'La distancia objetivo debe estar entre 1 y 50 km', it: 'La distanza obiettivo deve essere tra 1 e 50 km' },
  '無法取得目前位置，改以地圖中心規劃': { en: 'Couldn’t get your location — planning from the map centre instead', ja: '現在地を取得できないため、地図の中心から計画します', ko: '현재 위치를 가져올 수 없어 지도 중심으로 계획합니다', fr: 'Position introuvable — planification depuis le centre de la carte', de: 'Standort nicht verfügbar — Planung ab Kartenmitte', es: 'No se pudo obtener tu ubicación: se planifica desde el centro del mapa', it: 'Posizione non disponibile: pianificazione dal centro della mappa' },
  '無法辨識繪製的形狀，請重畫': { en: 'Couldn’t recognise the drawn shape, please redraw', ja: '描いた形を認識できません。描き直してください', ko: '그린 모양을 인식할 수 없습니다. 다시 그려 주세요', fr: 'Forme dessinée non reconnue, veuillez redessiner', de: 'Gezeichnete Form nicht erkennbar, bitte neu zeichnen', es: 'No se reconoce la forma dibujada, vuelve a dibujarla', it: 'Forma disegnata non riconosciuta, ridisegnala' },
  '形狀相似度': { en: 'Shape similarity', ja: '形状類似度', ko: '모양 유사도', fr: 'Similarité de forme', de: 'Formähnlichkeit', es: 'Similitud de forma', it: 'Somiglianza della forma' },
  '角度誤差': { en: 'Angle tolerance', ja: '角度許容差', ko: '각도 허용 오차', fr: 'Tolérance d’angle', de: 'Winkeltoleranz', es: 'Tolerancia de ángulo', it: 'Tolleranza angolare' },
  '維持原方向': { en: 'Keep drawn orientation', ja: '描いた向きを維持', ko: '그린 방향 유지', fr: 'Garder l’orientation dessinée', de: 'Gezeichnete Ausrichtung behalten', es: 'Mantener la orientación dibujada', it: 'Mantieni l’orientamento disegnato' },
  '任意角度': { en: 'Any angle', ja: '任意の角度', ko: '임의 각도', fr: 'N’importe quel angle', de: 'Beliebiger Winkel', es: 'Cualquier ángulo', it: 'Qualsiasi angolo' },
  '正在尋找最符合形狀的方位...': { en: 'Finding the best-matching orientation...', ja: '形状に最も合う方位を探しています...', ko: '모양에 가장 잘 맞는 방향을 찾는 중...', fr: 'Recherche de l’orientation la plus adaptée...', de: 'Beste Ausrichtung wird gesucht...', es: 'Buscando la orientación que mejor encaja...', it: 'Ricerca dell’orientamento più adatto...' },
  '方位調整': { en: 'Orientation adjusted', ja: '方位調整', ko: '방향 조정', fr: 'Orientation ajustée', de: 'Ausrichtung angepasst', es: 'Orientación ajustada', it: 'Orientamento regolato' },
  '實際距離': { en: 'Actual distance', ja: '実際の距離', ko: '실제 거리', fr: 'Distance réelle', de: 'Tatsächliche Distanz', es: 'Distancia real', it: 'Distanza effettiva' },
  '正在依實際里程校準距離...': { en: 'Calibrating the distance against the routed mileage...', ja: '実際の距離に合わせて調整中...', ko: '실제 거리에 맞춰 보정 중...', fr: 'Calibrage de la distance sur le kilométrage réel...', de: 'Distanz wird an die tatsächliche Strecke angepasst...', es: 'Calibrando la distancia con el kilometraje real...', it: 'Calibrazione della distanza sul chilometraggio reale...' },
  '正在優化路線形狀...': { en: 'Refining the route shape...', ja: 'ルートの形状を最適化中...', ko: '경로 모양을 다듬는 중...', fr: 'Affinage de la forme de l’itinéraire...', de: 'Routenform wird verfeinert...', es: 'Refinando la forma de la ruta...', it: 'Perfezionamento della forma del percorso...' },
  '最大偏差': { en: 'Max deviation', ja: '最大偏差', ko: '최대 편차', fr: 'Écart max', de: 'Max. Abweichung', es: 'Desviación máx.', it: 'Deviazione max' },
  '修剪來回路段': { en: 'Trim out-and-back segments', ja: '往復セグメントを刈り込む', ko: '왕복 구간 다듬기', fr: 'Élaguer les allers-retours', de: 'Hin-und-zurück-Abschnitte kürzen', es: 'Recortar tramos de ida y vuelta', it: 'Rifila i tratti andata-ritorno' },
  '正在修剪來回路段...': { en: 'Trimming out-and-back segments...', ja: '往復セグメントを刈り込み中...', ko: '왕복 구간을 다듬는 중...', fr: 'Élagage des allers-retours...', de: 'Hin-und-zurück-Abschnitte werden gekürzt...', es: 'Recortando tramos de ida y vuelta...', it: 'Rifilatura dei tratti andata-ritorno...' },
  '來回修剪': { en: 'Out-and-back trimmed', ja: '往復刈り込み', ko: '왕복 다듬기', fr: 'Allers-retours élagués', de: 'Hin-und-zurück gekürzt', es: 'Ida y vuelta recortada', it: 'Andata-ritorno rifilato' },
  '用繪圖板畫出形狀，即可在當前位置附近規劃最接近該形狀的 O繞跑步路線': { en: 'Draw a shape on the drawing board to plan a loop running route matching it near your current location', ja: 'お絵かきボードに形を描くと、現在地付近でその形に最も近い周回ランニングルートを計画できます', ko: '드로잉 보드에 모양을 그리면 현재 위치 근처에 그 모양과 가장 가까운 순환 러닝 경로를 계획할 수 있습니다', fr: 'Dessinez une forme sur le tableau pour planifier près de votre position une boucle de course s’en approchant', de: 'Zeichnen Sie eine Form auf das Zeichenbrett, um nahe Ihrem Standort eine passende Runden-Laufroute zu planen', es: 'Dibuja una forma en la pizarra para planificar cerca de tu ubicación una ruta circular de carrera que se le parezca', it: 'Disegna una forma sulla lavagna per pianificare vicino alla tua posizione un percorso di corsa ad anello che la ricalca' },
  '海拔範圍': { en: 'Elevation range', ja: '標高範囲', ko: '고도 범위', fr: 'Plage d’altitude', de: 'Höhenbereich', es: 'Rango de altitud', it: 'Intervallo di quota' },
  '平均坡度': { en: 'Average slope', ja: '平均勾配', ko: '평균 경사', fr: 'Pente moyenne', de: 'Mittlere Neigung', es: 'Pendiente media', it: 'Pendenza media' },
  '主流長度': { en: 'Main channel length', ja: '本流長', ko: '본류 길이', fr: 'Longueur du cours principal', de: 'Hauptgerinnelänge', es: 'Longitud del cauce principal', it: 'Lunghezza dell’asta principale' },
  '地形': { en: 'Terrain', ja: '地形', ko: '지형', fr: 'Relief', de: 'Gelände', es: 'Terreno', it: 'Terreno' },
  '水文': { en: 'Hydrology', ja: '水文', ko: '수문', fr: 'Hydrologie', de: 'Hydrologie', es: 'Hidrología', it: 'Idrologia' },
  '集水區域': { en: 'Catchment area', ja: '集水区域', ko: '집수 구역', fr: 'Zone de bassin', de: 'Einzugsbereich', es: 'Área de cuenca', it: 'Area del bacino' },
  '土壤含水量': { en: 'Soil moisture', ja: '土壌水分', ko: '토양 수분', fr: 'Humidité du sol', de: 'Bodenfeuchte', es: 'Humedad del suelo', it: 'Umidità del suolo' },
  '前期降雨': { en: 'Antecedent rainfall', ja: '先行降雨', ko: '선행 강우', fr: 'Pluie antérieure', de: 'Vorregen', es: 'Lluvia antecedente', it: 'Pioggia antecedente' },
  '預估逕流量': { en: 'Estimated runoff', ja: '推定流出量', ko: '예상 유출량', fr: 'Ruissellement estimé', de: 'Geschätzter Abfluss', es: 'Escorrentía estimada', it: 'Deflusso stimato' },
  '河川流量': { en: 'River discharge', ja: '河川流量', ko: '하천 유량', fr: 'Débit du cours d’eau', de: 'Abflussmenge', es: 'Caudal fluvial', it: 'Portata fluviale' },
  '溪水暴漲風險': { en: 'Flash-flood risk', ja: '増水リスク', ko: '급류 범람 위험', fr: 'Risque de crue soudaine', de: 'Sturzflutrisiko', es: 'Riesgo de crecida súbita', it: 'Rischio di piena improvvisa' },
  '土石流風險': { en: 'Debris-flow risk', ja: '土石流リスク', ko: '토석류 위험', fr: 'Risque de lave torrentielle', de: 'Murgangrisiko', es: 'Riesgo de flujo de detritos', it: 'Rischio di colata detritica' },
  '低': { en: 'Low', ja: '低', ko: '낮음', fr: 'Faible', de: 'Gering', es: 'Bajo', it: 'Basso' },
  '中': { en: 'Moderate', ja: '中', ko: '보통', fr: 'Modéré', de: 'Mittel', es: 'Moderado', it: 'Moderato' },
  '高': { en: 'High', ja: '高', ko: '높음', fr: 'Élevé', de: 'Hoch', es: 'Alto', it: 'Alto' },
  '極高': { en: 'Very high', ja: '非常に高い', ko: '매우 높음', fr: 'Très élevé', de: 'Sehr hoch', es: 'Muy alto', it: 'Molto alto' },
  '無法評估': { en: 'N/A', ja: '評価不可', ko: '평가 불가', fr: 'Indisponible', de: 'Nicht bewertbar', es: 'No disponible', it: 'Non valutabile' },
  '水文指標為粗略估算，僅供參考': { en: 'Hydrology metrics are rough estimates, for reference only', ja: '水文指標は概算値であり、参考程度です', ko: '수문 지표는 대략적인 추정치이며 참고용입니다', fr: 'Les indicateurs hydrologiques sont des estimations approximatives, à titre indicatif seulement', de: 'Hydrologische Werte sind grobe Schätzungen, nur als Anhaltspunkt', es: 'Los indicadores hidrológicos son estimaciones aproximadas, solo de referencia', it: 'Gli indicatori idrologici sono stime approssimative, solo a titolo indicativo' },
  '載入天氣與水文中…': { en: 'Loading weather and hydrology…', ja: '気象・水文データを読み込み中…', ko: '날씨 및 수문 데이터 불러오는 중…', fr: 'Chargement météo et hydrologie…', de: 'Wetter und Hydrologie werden geladen…', es: 'Cargando meteorología e hidrología…', it: 'Caricamento meteo e idrologia…' },
  '此日期無水文資料': { en: 'No hydrology data for this date', ja: 'この日の水文データはありません', ko: '이 날짜의 수문 데이터가 없습니다', fr: 'Aucune donnée hydrologique pour cette date', de: 'Keine Hydrologiedaten für dieses Datum', es: 'Sin datos hidrológicos para esta fecha', it: 'Nessun dato idrologico per questa data' },
  '詳細集水區': { en: 'Detailed catchment', ja: '詳細集水域', ko: '상세 집수 구역', fr: 'Bassin versant détaillé', de: 'Detailliertes Einzugsgebiet', es: 'Cuenca detallada', it: 'Bacino dettagliato' },
  '取得集水區': { en: 'Get catchment', ja: '集水域を取得', ko: '집수 구역 가져오기', fr: 'Obtenir le bassin versant', de: 'Einzugsgebiet abrufen', es: 'Obtener cuenca', it: 'Ottieni bacino' },
  '正在載入集水區域': { en: 'Loading catchment zone', ja: '集水域を読み込み中', ko: '집수 구역을 불러오는 중', fr: 'Chargement de la zone du bassin', de: 'Einzugsgebiet wird geladen', es: 'Cargando zona de la cuenca', it: 'Caricamento zona bacino' },
  '正在載入水文資訊': { en: 'Loading hydrology info', ja: '水文情報を読み込み中', ko: '수문 정보를 불러오는 중', fr: 'Chargement des infos hydrologiques', de: 'Hydrologie-Daten werden geladen', es: 'Cargando información hidrológica', it: 'Caricamento info idrologiche' },
  '集水區資訊已更新': { en: 'Catchment info updated', ja: '集水域情報を更新しました', ko: '집수 구역 정보가 업데이트됨', fr: 'Infos du bassin versant mises à jour', de: 'Einzugsgebietsdaten aktualisiert', es: 'Información de la cuenca actualizada', it: 'Info bacino aggiornate' },
  '完成規劃路線後點擊「取得集水區」': { en: 'After planning a route, tap “Get catchment”', ja: 'ルート作成後に「集水域を取得」を押してください', ko: '루트 계획 후 “집수 구역 가져오기”를 누르세요', fr: 'Après avoir planifié l’itinéraire, touchez « Obtenir le bassin versant »', de: 'Nach der Routenplanung „Einzugsgebiet abrufen“ wählen', es: 'Tras planificar la ruta, toca “Obtener cuenca”', it: 'Dopo aver pianificato il percorso, tocca “Ottieni bacino”' },
  '尚未載入集水區資訊': { en: 'No catchment info loaded yet', ja: '集水域情報は未読み込みです', ko: '아직 집수 구역 정보가 없습니다', fr: 'Aucune info de bassin versant chargée', de: 'Noch keine Einzugsgebietsdaten geladen', es: 'Aún no hay información de la cuenca', it: 'Nessuna info bacino caricata' },
  '停止': { en: 'Stop', ja: '停止', ko: '중지', fr: 'Arrêter', de: 'Stopp', es: 'Detener', it: 'Ferma' },
  '繼續': { en: 'Resume', ja: '再開', ko: '계속', fr: 'Reprendre', de: 'Fortsetzen', es: 'Reanudar', it: 'Riprendi' },
  '已暫停': { en: 'Paused', ja: '一時停止', ko: '일시정지', fr: 'En pause', de: 'Pausiert', es: 'En pausa', it: 'In pausa' },
  '已取消載入': { en: 'Loading cancelled', ja: '読み込みをキャンセルしました', ko: '로딩이 취소되었습니다', fr: 'Chargement annulé', de: 'Laden abgebrochen', es: 'Carga cancelada', it: 'Caricamento annullato' },
  '已取消路線規劃，已恢復至變更前狀態': { en: 'Route planning cancelled; reverted to previous state', ja: 'ルート計画をキャンセルし、変更前の状態に戻しました', ko: '경로 계획이 취소되어 이전 상태로 복원되었습니다', fr: 'Planification annulée, état précédent restauré', de: 'Routenplanung abgebrochen, vorheriger Zustand wiederhergestellt', es: 'Planificación cancelada; se restauró el estado anterior', it: 'Pianificazione annullata; ripristinato lo stato precedente' },
  '向上移': { en: 'Move up', ja: '上へ移動', ko: '위로 이동', fr: 'Monter', de: 'Nach oben', es: 'Subir', it: 'Sposta su' },
  '向下移': { en: 'Move down', ja: '下へ移動', ko: '아래로 이동', fr: 'Descendre', de: 'Nach unten', es: 'Bajar', it: 'Sposta giù' },
  '交換順序': { en: 'Swap order', ja: '順序を入替', ko: '순서 교환', fr: 'Échanger', de: 'Tauschen', es: 'Intercambiar', it: 'Scambia' },
  '向左捲動': { en: 'Scroll left', ja: '左へスクロール', ko: '왼쪽으로 스크롤', fr: 'Défiler à gauche', de: 'Nach links scrollen', es: 'Desplazar a la izquierda', it: 'Scorri a sinistra' },
  '向右捲動': { en: 'Scroll right', ja: '右へスクロール', ko: '오른쪽으로 스크롤', fr: 'Défiler à droite', de: 'Nach rechts scrollen', es: 'Desplazar a la derecha', it: 'Scorri a destra' },
  '該時段的天氣狀況與代表圖示': { en: 'Weather condition and icon for this time slot', ja: 'この時間帯の天気状況と代表アイコン', ko: '해당 시간대의 날씨 상태와 대표 아이콘', fr: 'Conditions météo et icône pour ce créneau', de: 'Wetterlage und Symbol für diesen Zeitraum', es: 'Estado del tiempo e icono de este intervalo', it: 'Condizioni meteo e icona per questa fascia oraria' },
  '該時段的預估氣溫（攝氏）': { en: 'Estimated air temperature for this time slot (°C)', ja: 'この時間帯の予想気温（摂氏）', ko: '해당 시간대의 예상 기온(섭씨)', fr: 'Température prévue pour ce créneau (°C)', de: 'Erwartete Lufttemperatur für diesen Zeitraum (°C)', es: 'Temperatura estimada de este intervalo (°C)', it: 'Temperatura prevista per questa fascia (°C)' },
  '該時段每小時累積降雨量（毫米）': { en: 'Hourly rainfall accumulation for this time slot (mm)', ja: 'この時間帯の1時間あたりの降水量（ミリ）', ko: '해당 시간대의 시간당 누적 강수량(mm)', fr: 'Cumul de pluie horaire pour ce créneau (mm)', de: 'Stündliche Regenmenge für diesen Zeitraum (mm)', es: 'Lluvia acumulada por hora en este intervalo (mm)', it: 'Pioggia oraria accumulata in questa fascia (mm)' },
  '該時段出現降雨的機率百分比': { en: 'Percentage chance of rain in this time slot', ja: 'この時間帯に雨が降る確率（％）', ko: '해당 시간대에 비가 올 확률(%)', fr: 'Probabilité de pluie pour ce créneau (%)', de: 'Regenwahrscheinlichkeit für diesen Zeitraum (%)', es: 'Probabilidad de lluvia en este intervalo (%)', it: 'Probabilità di pioggia in questa fascia (%)' },
  '當日預報的最高氣溫': { en: 'Forecast high temperature for the day', ja: 'その日の予報最高気温', ko: '해당 일의 예보 최고 기온', fr: 'Température maximale prévue du jour', de: 'Vorhergesagte Tageshöchsttemperatur', es: 'Temperatura máxima prevista del día', it: 'Temperatura massima prevista del giorno' },
  '當日預報的最低氣溫': { en: 'Forecast low temperature for the day', ja: 'その日の予報最低気温', ko: '해당 일의 예보 최저 기온', fr: 'Température minimale prévue du jour', de: 'Vorhergesagte Tagestiefsttemperatur', es: 'Temperatura mínima prevista del día', it: 'Temperatura minima prevista del giorno' },
  '綜合氣溫、濕度與風速後的人體實際感受溫度': { en: 'How hot or cold it actually feels, combining temperature, humidity and wind', ja: '気温・湿度・風速を総合した体感温度', ko: '기온, 습도, 풍속을 종합한 체감 온도', fr: 'Température ressentie combinant température, humidité et vent', de: 'Gefühlte Temperatur aus Temperatur, Luftfeuchte und Wind', es: 'Sensación térmica según temperatura, humedad y viento', it: 'Temperatura percepita combinando temperatura, umidità e vento' },
  '空氣相對濕度百分比': { en: 'Relative air humidity percentage', ja: '空気の相対湿度（％）', ko: '공기의 상대 습도(%)', fr: 'Humidité relative de l’air (%)', de: 'Relative Luftfeuchtigkeit (%)', es: 'Humedad relativa del aire (%)', it: 'Umidità relativa dell’aria (%)' },
  '空氣達到飽和凝結的溫度，愈接近氣溫代表愈潮濕': { en: 'Temperature at which air saturates; the closer to air temperature, the more humid', ja: '空気が飽和して結露する温度。気温に近いほど湿っています', ko: '공기가 포화되어 응결하는 온도로, 기온에 가까울수록 습합니다', fr: 'Température de saturation de l’air ; plus elle est proche de la température, plus l’air est humide', de: 'Temperatur, bei der Luft gesättigt ist; je näher an der Lufttemperatur, desto feuchter', es: 'Temperatura de saturación del aire; cuanto más cerca de la temperatura, más húmedo', it: 'Temperatura di saturazione dell’aria; più è vicina alla temperatura, più è umido' },
  '天空被雲層覆蓋的比例': { en: 'Fraction of the sky covered by cloud', ja: '空が雲に覆われている割合', ko: '하늘이 구름으로 덮인 비율', fr: 'Proportion du ciel couverte de nuages', de: 'Anteil des von Wolken bedeckten Himmels', es: 'Proporción del cielo cubierta por nubes', it: 'Quota di cielo coperta da nuvole' },
  '該時段的平均風速': { en: 'Average wind speed for this time slot', ja: 'この時間帯の平均風速', ko: '해당 시간대의 평균 풍속', fr: 'Vitesse moyenne du vent pour ce créneau', de: 'Mittlere Windgeschwindigkeit für diesen Zeitraum', es: 'Velocidad media del viento en este intervalo', it: 'Velocità media del vento in questa fascia' },
  '該時段的最大瞬間風速': { en: 'Peak gust speed for this time slot', ja: 'この時間帯の最大瞬間風速', ko: '해당 시간대의 최대 순간 풍속', fr: 'Rafale maximale pour ce créneau', de: 'Maximale Böengeschwindigkeit für diesen Zeitraum', es: 'Ráfaga máxima en este intervalo', it: 'Raffica massima in questa fascia' },
  '紫外線指數，數值愈高愈需加強防曬': { en: 'UV index; higher values mean stronger sun protection is needed', ja: '紫外線指数。数値が高いほど日焼け対策が必要です', ko: '자외선 지수로, 값이 높을수록 자외선 차단이 필요합니다', fr: 'Indice UV ; plus il est élevé, plus la protection solaire est nécessaire', de: 'UV-Index; je höher, desto mehr Sonnenschutz nötig', es: 'Índice UV; a mayor valor, más protección solar necesaria', it: 'Indice UV; più è alto, più serve protezione solare' },
  '水平方向可看清物體的最大距離': { en: 'Maximum horizontal distance at which objects are clearly visible', ja: '水平方向で物体を視認できる最大距離', ko: '수평 방향으로 물체를 뚜렷이 볼 수 있는 최대 거리', fr: 'Distance horizontale maximale à laquelle on distingue les objets', de: 'Maximale horizontale Sichtweite für Objekte', es: 'Distancia horizontal máxima a la que se ven los objetos con claridad', it: 'Distanza orizzontale massima a cui gli oggetti sono ben visibili' },
  '當日可照射到陽光的總時數': { en: 'Total hours of sunshine for the day', ja: 'その日の日照時間の合計', ko: '해당 일의 총 일조 시간', fr: 'Nombre total d’heures d’ensoleillement du jour', de: 'Gesamte Sonnenscheindauer des Tages', es: 'Horas totales de sol del día', it: 'Ore totali di sole del giorno' },
  '太陽短波輻射強度': { en: 'Solar shortwave radiation intensity', ja: '太陽短波放射の強度', ko: '태양 단파 복사 강도', fr: 'Intensité du rayonnement solaire à ondes courtes', de: 'Intensität der kurzwelligen Solarstrahlung', es: 'Intensidad de la radiación solar de onda corta', it: 'Intensità della radiazione solare a onde corte' },
  '當日太陽升起的時刻': { en: 'Time of sunrise for the day', ja: 'その日の日の出時刻', ko: '해당 일의 일출 시각', fr: 'Heure du lever du soleil du jour', de: 'Uhrzeit des Sonnenaufgangs', es: 'Hora de salida del sol del día', it: 'Ora dell’alba del giorno' },
  '當日太陽落下的時刻': { en: 'Time of sunset for the day', ja: 'その日の日の入り時刻', ko: '해당 일의 일몰 시각', fr: 'Heure du coucher du soleil du jour', de: 'Uhrzeit des Sonnenuntergangs', es: 'Hora de puesta del sol del día', it: 'Ora del tramonto del giorno' },
  '沿路線從起點累積到此點的里程': { en: 'Cumulative distance from the start along the route to this point', ja: 'ルートに沿って起点からこの地点までの累積距離', ko: '경로를 따라 출발점부터 이 지점까지의 누적 거리', fr: 'Distance cumulée depuis le départ le long de l’itinéraire jusqu’à ce point', de: 'Aufsummierte Distanz vom Start entlang der Route bis zu diesem Punkt', es: 'Distancia acumulada desde el inicio a lo largo de la ruta hasta este punto', it: 'Distanza cumulata dalla partenza lungo il percorso fino a questo punto' },
  '此點地面的高程': { en: 'Ground elevation at this point', ja: 'この地点の地面の標高', ko: '이 지점의 지면 고도', fr: 'Altitude du sol à ce point', de: 'Geländehöhe an diesem Punkt', es: 'Altitud del terreno en este punto', it: 'Quota del terreno in questo punto' },
  '此點的經緯度座標（點擊可複製）': { en: 'Latitude/longitude of this point (click to copy)', ja: 'この地点の緯度・経度（クリックでコピー）', ko: '이 지점의 위도·경도 (클릭하여 복사)', fr: 'Latitude/longitude de ce point (cliquer pour copier)', de: 'Breiten-/Längengrad dieses Punktes (zum Kopieren klicken)', es: 'Latitud/longitud de este punto (clic para copiar)', it: 'Latitudine/longitudine di questo punto (clic per copiare)' },
  '雨水最終匯流至此出水口的地表範圍面積': { en: 'Surface area whose rainfall ultimately drains to this outlet', ja: '雨水が最終的にこの流出口へ集まる地表の面積', ko: '빗물이 최종적으로 이 유출구로 모이는 지표 면적', fr: 'Superficie dont les eaux de pluie s’écoulent finalement vers cet exutoire', de: 'Fläche, deren Niederschlag letztlich zu diesem Auslass abfließt', es: 'Superficie cuya lluvia drena finalmente hacia este desagüe', it: 'Superficie la cui pioggia confluisce infine verso questo sbocco' },
  '集水區最低匯流點（出水口）的高程': { en: 'Elevation of the catchment’s lowest drainage point (outlet)', ja: '集水域の最低流出点（流出口）の標高', ko: '집수 구역의 최저 배수 지점(유출구) 고도', fr: 'Altitude du point de drainage le plus bas du bassin (exutoire)', de: 'Höhe des tiefsten Abflusspunkts des Einzugsgebiets (Auslass)', es: 'Altitud del punto de drenaje más bajo de la cuenca (desagüe)', it: 'Quota del punto di deflusso più basso del bacino (sbocco)' },
  '集水區內最低到最高的高程差': { en: 'Elevation difference from the lowest to the highest point in the catchment', ja: '集水域内の最低点から最高点までの標高差', ko: '집수 구역 내 최저점부터 최고점까지의 고도 차', fr: 'Dénivelé entre le point le plus bas et le plus haut du bassin', de: 'Höhenunterschied zwischen tiefstem und höchstem Punkt im Einzugsgebiet', es: 'Diferencia de altitud entre el punto más bajo y el más alto de la cuenca', it: 'Dislivello tra il punto più basso e quello più alto del bacino' },
  '集水區地表的平均傾斜角度': { en: 'Average slope angle of the catchment terrain', ja: '集水域地表の平均傾斜角', ko: '집수 구역 지표의 평균 경사각', fr: 'Angle de pente moyen du terrain du bassin', de: 'Mittlerer Neigungswinkel des Einzugsgebiets', es: 'Ángulo de pendiente medio del terreno de la cuenca', it: 'Pendenza media del terreno del bacino' },
  '集水區內最長匯流路徑（主河道）的長度': { en: 'Length of the longest drainage path (main channel) in the catchment', ja: '集水域内で最長の流路（本流）の長さ', ko: '집수 구역 내 가장 긴 유로(본류)의 길이', fr: 'Longueur du plus long chemin d’écoulement (cours principal) du bassin', de: 'Länge des längsten Fließwegs (Hauptgerinne) im Einzugsgebiet', es: 'Longitud del cauce de drenaje más largo (canal principal) de la cuenca', it: 'Lunghezza del percorso di deflusso più lungo (asta principale) del bacino' },
  '根區土壤的水分飽和百分比，愈高愈易形成逕流': { en: 'Root-zone soil moisture saturation; higher values make runoff more likely', ja: '根圏土壌の水分飽和度。高いほど表面流出が起きやすくなります', ko: '뿌리 영역 토양의 수분 포화도로, 높을수록 유출이 잘 발생합니다', fr: 'Saturation en eau du sol dans la zone racinaire ; plus elle est élevée, plus le ruissellement est probable', de: 'Bodenfeuchtesättigung im Wurzelbereich; höhere Werte begünstigen Abfluss', es: 'Saturación de humedad del suelo en la zona radicular; a mayor valor, más escorrentía', it: 'Saturazione idrica del suolo nella zona radicale; più è alta, più facilmente si forma deflusso' },
  '事件前 24／72 小時的累積雨量，反映地表既有濕度': { en: 'Rainfall accumulated in the 24/72 h before the event, indicating existing ground wetness', ja: 'イベント前24／72時間の積算雨量。地表の既存の湿り具合を反映します', ko: '사건 전 24／72시간 누적 강우량으로, 지표의 기존 습윤 상태를 반영합니다', fr: 'Pluie cumulée dans les 24/72 h précédant l’événement, reflétant l’humidité déjà présente du sol', de: 'Niederschlag der 24/72 h vor dem Ereignis, zeigt die bereits vorhandene Bodennässe', es: 'Lluvia acumulada en las 24/72 h previas al evento, refleja la humedad ya existente del suelo', it: 'Pioggia cumulata nelle 24/72 h prima dell’evento, indica l’umidità già presente del suolo' },
  '依 SCS-CN 法估算此次降雨形成的地表逕流體積': { en: 'Surface runoff volume from this rainfall, estimated with the SCS-CN method', ja: 'SCS-CN法で推定した今回の降雨による表面流出量', ko: 'SCS-CN 방법으로 추정한 이번 강우의 지표 유출량', fr: 'Volume de ruissellement de cette pluie, estimé par la méthode SCS-CN', de: 'Oberflächenabfluss dieses Niederschlags, geschätzt nach der SCS-CN-Methode', es: 'Volumen de escorrentía de esta lluvia, estimado con el método SCS-CN', it: 'Volume di deflusso superficiale di questa pioggia, stimato con il metodo SCS-CN' },
  '區域河道的模擬流量，以及相對於常態的距平': { en: 'Simulated river discharge for the area and its anomaly versus normal', ja: '地域河川の模擬流量と、平年からの偏差', ko: '지역 하천의 모의 유량과 평년 대비 편차', fr: 'Débit simulé du cours d’eau régional et son écart par rapport à la normale', de: 'Simulierter Abfluss des regionalen Gewässers und Abweichung vom Normalwert', es: 'Caudal simulado del cauce regional y su anomalía respecto a lo normal', it: 'Portata simulata del corso d’acqua regionale e la sua anomalia rispetto alla norma' },
  '綜合降雨強度、土壤濕度與地形研判的溪水暴漲參考等級（非官方警報）': { en: 'Reference flash-flood level from rain intensity, soil moisture and terrain (not an official alert)', ja: '降雨強度・土壌水分・地形から判断した増水の参考レベル（公式警報ではありません）', ko: '강우 강도, 토양 습도, 지형을 종합한 급류 참고 등급 (공식 경보 아님)', fr: 'Niveau indicatif de crue soudaine d’après l’intensité de pluie, l’humidité du sol et le relief (pas une alerte officielle)', de: 'Richtwert für Sturzfluten aus Regenintensität, Bodenfeuchte und Gelände (keine amtliche Warnung)', es: 'Nivel de referencia de crecida súbita según intensidad de lluvia, humedad del suelo y relieve (no es un aviso oficial)', it: 'Livello indicativo di piena improvvisa da intensità di pioggia, umidità del suolo e morfologia (non è un’allerta ufficiale)' },
  '依降雨強度—延時門檻與坡度、濕度研判的土石流參考等級（非官方警報）': { en: 'Reference debris-flow level from rainfall intensity-duration thresholds, slope and moisture (not an official alert)', ja: '降雨強度・継続時間の閾値と傾斜・湿度から判断した土石流の参考レベル（公式警報ではありません）', ko: '강우 강도–지속시간 임계값과 경사, 습도를 종합한 토석류 참고 등급 (공식 경보 아님)', fr: 'Niveau indicatif de lave torrentielle d’après les seuils intensité-durée de pluie, la pente et l’humidité (pas une alerte officielle)', de: 'Richtwert für Murgänge aus Regen-Intensitäts-Dauer-Schwellen, Hangneigung und Feuchte (keine amtliche Warnung)', es: 'Nivel de referencia de flujo de detritos según umbrales intensidad-duración de lluvia, pendiente y humedad (no es un aviso oficial)', it: 'Livello indicativo di colata detritica da soglie intensità-durata di pioggia, pendenza e umidità (non è un’allerta ufficiale)' },
  '時間': { en: 'Time', ja: '時刻', ko: '시간', fr: 'Heure', de: 'Zeit', es: 'Hora', it: 'Ora' },
  '今日': { en: 'Today', ja: '今日', ko: '오늘', fr: 'Aujourd’hui', de: 'Heute', es: 'Hoy', it: 'Oggi' },
  '現在': { en: 'Now', ja: '現在', ko: '지금', fr: 'Maintenant', de: 'Jetzt', es: 'Ahora', it: 'Ora' },
  '設為今日': { en: 'Set to today', ja: '今日に設定', ko: '오늘로 설정', fr: 'Régler sur aujourd’hui', de: 'Auf heute setzen', es: 'Establecer a hoy', it: 'Imposta a oggi' },
  '設為現在': { en: 'Set to now', ja: '現在時刻に設定', ko: '지금으로 설정', fr: 'Régler sur maintenant', de: 'Auf jetzt setzen', es: 'Establecer a ahora', it: 'Imposta ad ora' },
  '坐標': { en: 'Coordinates', ja: '座標', ko: '좌표', fr: 'Coordonnées', de: 'Koordinaten', es: 'Coordenadas', it: 'Coordinate' },
  '座標': { en: 'Coordinates', ja: '座標', ko: '좌표', fr: 'Coordonnées', de: 'Koordinaten', es: 'Coordenadas', it: 'Coordinate' },
  '點擊複製': { en: 'Click to copy', ja: 'クリックしてコピー', ko: '클릭하여 복사', fr: 'Cliquer pour copier', de: 'Zum Kopieren klicken', es: 'Clic para copiar', it: 'Fai clic per copiare' },
  '點擊複製座標': { en: 'Click to copy coordinates', ja: 'クリックして座標をコピー', ko: '클릭하여 좌표 복사', fr: 'Cliquer pour copier les coordonnées', de: 'Koordinaten kopieren', es: 'Clic para copiar coordenadas', it: 'Fai clic per copiare coordinate' },
  '在 Windy 開啟': { en: 'Open in Windy', ja: 'Windyで開く', ko: 'Windy에서 열기', fr: 'Ouvrir dans Windy', de: 'In Windy öffnen', es: 'Abrir en Windy', it: 'Apri in Windy' },
  '開啟 Windy': { en: 'Open Windy', ja: 'Windyを開く', ko: 'Windy 열기', fr: 'Ouvrir Windy', de: 'Windy öffnen', es: 'Abrir Windy', it: 'Apri Windy' },
  '設為航點': { en: 'Set as waypoint', ja: 'ウェイポイントに設定', ko: '웨이포인트로 설정', fr: 'Définir comme waypoint', de: 'Als Wegpunkt setzen', es: 'Definir como waypoint', it: 'Imposta come waypoint' },
  '開啟天氣卡': { en: 'Open weather card', ja: '天気カードを開く', ko: '날씨 카드 열기', fr: 'Ouvrir la carte météo', de: 'Wetterkarte öffnen', es: 'Abrir tarjeta del tiempo', it: 'Apri scheda meteo' },
  '清除 GPS 游標': { en: 'Clear GPS cursor', ja: 'GPSカーソルを消去', ko: 'GPS 커서 지우기', fr: 'Effacer le curseur GPS', de: 'GPS-Cursor löschen', es: 'Borrar cursor GPS', it: 'Cancella cursore GPS' },
  '關閉選單': { en: 'Close menu', ja: 'メニューを閉じる', ko: '메뉴 닫기', fr: 'Fermer le menu', de: 'Menü schließen', es: 'Cerrar menú', it: 'Chiudi menu' },
  '拖曳至此刪除': { en: 'Drag here to delete', ja: 'ここへドラッグして削除', ko: '여기로 끌어 삭제', fr: 'Glisser ici pour supprimer', de: 'Zum Löschen hierher ziehen', es: 'Arrastra aquí para borrar', it: 'Trascina qui per eliminare' },
  '線上模式': { en: 'Online mode', ja: 'オンラインモード', ko: '온라인 모드', fr: 'Mode en ligne', de: 'Online-Modus', es: 'Modo en línea', it: 'Modalità online' },
  '離線模式': { en: 'Offline mode', ja: 'オフラインモード', ko: '오프라인 모드', fr: 'Mode hors ligne', de: 'Offline-Modus', es: 'Modo sin conexión', it: 'Modalità offline' },
  '瀏覽防誤觸鎖定': { en: 'Browse lock (prevent accidental edits)', ja: '誤操作防止ロック（閲覧専用）', ko: '오터치 방지 잠금 (탐색 전용)', fr: 'Verrouillage de navigation', de: 'Ansichtssperre (versehentliche Änderungen verhindern)', es: 'Bloqueo de navegación (evitar toques accidentales)', it: 'Blocco navigazione (evita tocchi accidentali)' },
  '解除防誤觸鎖定': { en: 'Unlock browse mode', ja: '誤操作防止ロックを解除', ko: '오터치 방지 잠금 해제', fr: 'Déverrouiller la navigation', de: 'Ansichtssperre aufheben', es: 'Desbloquear navegación', it: 'Sblocca navigazione' },
  '已開啟防誤觸鎖定（僅供瀏覽地圖）': { en: 'Browse lock enabled (pan & zoom only)', ja: '誤操作防止ロックを有効化（地図の閲覧のみ）', ko: '오터치 방지 잠금이 켜졌습니다 (지도 탐색 전용)', fr: 'Verrouillage activé (navigation seule)', de: 'Ansichtssperre aktiviert (nur Verschieben/Zoomen)', es: 'Bloqueo activado (solo explorar el mapa)', it: 'Blocco attivato (solo esplorazione mappa)' },
  '已解除防誤觸鎖定': { en: 'Browse lock disabled', ja: '誤操作防止ロックを解除しました', ko: '오터치 방지 잠금이 해제되었습니다', fr: 'Verrouillage désactivé', de: 'Ansichtssperre aufgehoben', es: 'Bloqueo desactivado', it: 'Blocco disattivato' },
  '防誤觸鎖定中，請先點左側鎖定鈕解除': { en: 'Browse lock is on — tap the lock button to edit', ja: 'ロック中です。左のロックボタンで解除してください', ko: '잠금 상태입니다. 왼쪽 잠금 버튼으로 해제하세요', fr: 'Verrouillé — touchez le cadenas à gauche pour modifier', de: 'Gesperrt — zum Bearbeiten links auf das Schloss tippen', es: 'Bloqueado — pulsa el candado izquierdo para editar', it: 'Bloccato — tocca il lucchetto a sinistra per modificare' },
  'GPS 定位／持續跟隨': { en: 'GPS locate / follow mode', ja: 'GPS 現在地／追従モード', ko: 'GPS 위치 / 추적 모드', fr: 'GPS localiser / suivre', de: 'GPS-Ortung / Verfolgen', es: 'GPS ubicar / seguir', it: 'GPS posizione / segui' },
  'GPS 持續跟隨中（點擊停止）': { en: 'GPS following (tap to stop)', ja: 'GPS 追従中（タップして停止）', ko: 'GPS 추적 중 (탭하여 중지)', fr: 'Suivi GPS actif (toucher pour arrêter)', de: 'GPS-Verfolgung aktiv (tippen zum Stoppen)', es: 'Seguimiento GPS activo (toca para detener)', it: 'Monitoraggio GPS attivo (tocca per fermare)' },
  'GPS 定位中（點擊恢復跟隨）': { en: 'GPS active (tap to re-center & follow)', ja: 'GPS 測位中（タップして追従を再開）', ko: 'GPS 활성 (탭하여 다시 따라가기)', fr: 'GPS actif (toucher pour recentrer et suivre)', de: 'GPS aktiv (tippen zum Zentrieren & Verfolgen)', es: 'GPS activo (toca para centrar y seguir)', it: 'GPS attivo (tocca per ricentrare e seguire)' },
  '已開啟 GPS 持續跟隨': { en: 'GPS follow enabled', ja: 'GPS 追従を開始しました', ko: 'GPS 추적이 시작되었습니다', fr: 'Suivi GPS activé', de: 'GPS-Verfolgung aktiviert', es: 'Seguimiento GPS activado', it: 'Monitoraggio GPS attivato' },
  '已恢復 GPS 持續跟隨': { en: 'Resumed GPS follow', ja: 'GPS 追従を再開しました', ko: 'GPS 추적을 재개했습니다', fr: 'Suivi GPS repris', de: 'GPS-Verfolgung fortgesetzt', es: 'Seguimiento GPS reanudado', it: 'Monitoraggio GPS ripreso' },
  '已停止 GPS 持續跟隨': { en: 'GPS follow stopped', ja: 'GPS 追従を停止しました', ko: 'GPS 추적이 중지되었습니다', fr: 'Suivi GPS arrêté', de: 'GPS-Verfolgung gestoppt', es: 'Seguimiento GPS detenido', it: 'Monitoraggio GPS interrotto' },
  '開啟離線地圖管理': { en: 'Open offline map manager', ja: 'オフライン地図管理を開く', ko: '오프라인 지도 관리 열기', fr: 'Ouvrir le gestionnaire hors ligne', de: 'Offline-Kartenverwaltung öffnen', es: 'Abrir gestor de mapas sin conexión', it: 'Apri gestione mappe offline' },
  '離線': { en: 'Offline', ja: 'オフライン', ko: '오프라인', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión', it: 'Offline' },
  '離線 · 已快取圖磚': { en: 'Offline · Cached tiles', ja: 'オフライン・キャッシュ済', ko: '오프라인 · 캐시됨', fr: 'Hors ligne · Tuiles en cache', de: 'Offline · Gecachte Kacheln', es: 'Sin conexión · Teselas en caché', it: 'Offline · Tile in cache' },
  '離線 · 無快取': { en: 'Offline · No cache', ja: 'オフライン・キャッシュなし', ko: '오프라인 · 캐시 없음', fr: 'Hors ligne · Sans cache', de: 'Offline · Kein Cache', es: 'Sin conexión · Sin caché', it: 'Offline · Nessuna cache' },
  '離線圖磚': { en: 'Offline tiles', ja: 'オフラインタイル', ko: '오프라인 타일', fr: 'Tuiles hors ligne', de: 'Offline-Kacheln', es: 'Teselas offline', it: 'Tile offline' },
  '離線圖磚包': { en: 'Offline tile pack', ja: 'オフラインタイルパック', ko: '오프라인 타일 팩', fr: 'Pack de tuiles hors ligne', de: 'Offline-Kachelpaket', es: 'Paquete de teselas offline', it: 'Pacchetto tile offline' },
  '尚無離線圖磚包': { en: 'No offline tile packs yet', ja: 'オフラインタイルパックはまだありません', ko: '아직 오프라인 타일 팩이 없습니다', fr: 'Aucun pack de tuiles hors ligne', de: 'Noch keine Offline-Kachelpakete', es: 'Aún no hay paquetes de teselas offline', it: 'Nessun pacchetto tile offline' },
  '離線快取不支援': { en: 'Offline cache is not supported', ja: 'オフラインキャッシュは非対応です', ko: '오프라인 캐시가 지원되지 않습니다', fr: 'Le cache hors ligne n’est pas pris en charge', de: 'Offline-Cache wird nicht unterstützt', es: 'La caché offline no es compatible', it: 'Cache offline non supportata' },
  '清除全部圖磚': { en: 'Clear all tiles', ja: 'すべてのタイルを消去', ko: '모든 타일 지우기', fr: 'Effacer toutes les tuiles', de: 'Alle Kacheln löschen', es: 'Borrar todas las teselas', it: 'Cancella tutte le tile' },
  '清除全部離線圖磚': { en: 'Clear all offline tiles', ja: 'すべてのオフラインタイルを消去', ko: '모든 오프라인 타일 지우기', fr: 'Effacer toutes les tuiles hors ligne', de: 'Alle Offline-Kacheln löschen', es: 'Borrar todas las teselas offline', it: 'Cancella tutte le tile offline' },
  '刪除此圖磚包': { en: 'Delete this tile pack', ja: 'このタイルパックを削除', ko: '이 타일 팩 삭제', fr: 'Supprimer ce pack de tuiles', de: 'Dieses Kachelpaket löschen', es: 'Eliminar este paquete de teselas', it: 'Elimina questo pacchetto tile' },
  '張圖磚': { en: 'tiles', ja: 'タイル', ko: '타일', fr: 'tuiles', de: 'Kacheln', es: 'teselas', it: 'tile' },
  '未知圖層': { en: 'Unknown layer', ja: '不明なレイヤー', ko: '알 수 없는 레이어', fr: 'Couche inconnue', de: 'Unbekannter Layer', es: 'Capa desconocida', it: 'Layer sconosciuto' },
  '未知時間': { en: 'Unknown time', ja: '不明な時刻', ko: '알 수 없는 시간', fr: 'Heure inconnue', de: 'Unbekannte Zeit', es: 'Hora desconocida', it: 'Ora sconosciuta' },
  '不完整': { en: 'Incomplete', ja: '未完了', ko: '미완료', fr: 'Incomplet', de: 'Unvollständig', es: 'Incompleto', it: 'Incompleto' },
  '路線快取': { en: 'Route cache', ja: 'ルートキャッシュ', ko: '루트 캐시', fr: 'Cache itinéraire', de: 'Routen-Cache', es: 'Caché de ruta', it: 'Cache percorso' },
  '範圍快取': { en: 'Area cache', ja: '範囲キャッシュ', ko: '범위 캐시', fr: 'Cache de zone', de: 'Bereichs-Cache', es: 'Caché de área', it: 'Cache area' },
  '已清除全部離線圖磚': { en: 'All offline tiles cleared', ja: 'すべてのオフラインタイルを消去しました', ko: '모든 오프라인 타일을 지웠습니다', fr: 'Toutes les tuiles hors ligne ont été effacées', de: 'Alle Offline-Kacheln gelöscht', es: 'Todas las teselas offline se borraron', it: 'Tutte le tile offline sono state cancellate' },
  '刪除圖磚包失敗': { en: 'Tile pack delete failed', ja: 'タイルパックの削除に失敗しました', ko: '타일 팩 삭제 실패', fr: 'Échec de la suppression du pack de tuiles', de: 'Kachelpaket konnte nicht gelöscht werden', es: 'Error al eliminar paquete de teselas', it: 'Eliminazione pacchetto tile non riuscita' },
  '清除全部圖磚失敗': { en: 'Clear all tiles failed', ja: 'すべてのタイルの消去に失敗しました', ko: '모든 타일 지우기 실패', fr: 'Échec de l’effacement des tuiles', de: 'Alle Kacheln löschen fehlgeschlagen', es: 'Error al borrar todas las teselas', it: 'Cancellazione di tutte le tile non riuscita' },
  '快取瓦片：不支援': { en: 'Cached tiles: not supported', ja: 'キャッシュタイル：非対応', ko: '캐시 타일: 지원 안 됨', fr: 'Tuiles en cache : non pris en charge', de: 'Gecachte Kacheln: nicht unterstützt', es: 'Teselas en caché: no compatible', it: 'Tile in cache: non supportato' },
  '快取瓦片：0 個': { en: 'Cached tiles: 0', ja: 'キャッシュタイル：0', ko: '캐시 타일: 0개', fr: 'Tuiles en cache : 0', de: 'Gecachte Kacheln: 0', es: 'Teselas en caché: 0', it: 'Tile in cache: 0' },
  '取得離線底圖': { en: 'Get offline base maps', ja: 'オフライン地図を入手', ko: '오프라인 지도 받기', fr: 'Obtenir des cartes hors ligne', de: 'Offline-Karten holen', es: 'Obtener mapas offline', it: 'Ottieni mappe offline' },
  '離線底圖': { en: 'Offline map', ja: 'オフライン地図', ko: '오프라인 지도', fr: 'Carte hors ligne', de: 'Offline-Karte', es: 'Mapa sin conexión', it: 'Mappa offline' },
  '離線底圖匯入僅支援 App 版': { en: 'Offline base map import is only supported in the App', ja: 'オフライン背景地図の読み込みはアプリ版のみ対応しています', ko: '오프라인 배경 지도 가져오기는 앱 버전에서만 지원됩니다', fr: 'L’import de fond de carte hors ligne est uniquement pris en charge dans l’app', de: 'Der Import von Offline-Basiskarten wird nur in der App unterstützt', es: 'La importación de mapas base offline solo está disponible en la app', it: 'L’importazione delle mappe base offline è supportata solo nell’app' },
  '離線底圖主題僅支援 Android App': { en: 'Offline map render themes are only supported on Android App', ja: 'オフライン地図テーマは Android アプリ版のみ対応しています', ko: '오프라인 지도 테마는 Android 앱 버전에서만 지원됩니다', fr: 'Les thèmes de carte hors ligne sont uniquement pris en charge sur l’app Android', de: 'Offline-Kartenthemes werden nur in der Android-App unterstützt', es: 'Los temas de mapa offline solo están disponibles en la app Android', it: 'I temi mappa offline sono supportati solo nell’app Android' },
  '匯入主題': { en: 'Import theme', ja: 'テーマを読み込む', ko: '테마 가져오기', fr: 'Importer le thème', de: 'Theme importieren', es: 'Importar tema', it: 'Importa tema' },
  '匯入魯地圖主題風格 (.xml / .zip)': { en: 'Import Mapsforge / Rudy Map render theme (.xml / .zip)', ja: 'Mapsforge / Rudy Map テーマを読み込む (.xml / .zip)', ko: 'Mapsforge / Rudy Map 테마 가져오기 (.xml / .zip)', fr: 'Importer un thème Mapsforge / Rudy Map (.xml / .zip)', de: 'Mapsforge-/Rudy-Map-Theme importieren (.xml / .zip)', es: 'Importar tema Mapsforge / Rudy Map (.xml / .zip)', it: 'Importa tema Mapsforge / Rudy Map (.xml / .zip)' },
  '離線底圖主題風格': { en: 'Offline map render theme', ja: 'オフライン地図テーマ', ko: '오프라인 지도 테마', fr: 'Thème de carte hors ligne', de: 'Offline-Kartentheme', es: 'Tema de mapa offline', it: 'Tema mappa offline' },
  '預設風格 (OSMARENDER)': { en: 'Default theme (OSMARENDER)', ja: 'デフォルトテーマ (OSMARENDER)', ko: '기본 테마 (OSMARENDER)', fr: 'Thème par défaut (OSMARENDER)', de: 'Standard-Theme (OSMARENDER)', es: 'Tema predeterminado (OSMARENDER)', it: 'Tema predefinito (OSMARENDER)' },
  '移除此主題風格': { en: 'Remove this theme', ja: 'このテーマを削除', ko: '이 테마 삭제', fr: 'Supprimer ce thème', de: 'Dieses Theme entfernen', es: 'Eliminar este tema', it: 'Rimuovi questo tema' },
  '匯入主題風格': { en: 'Importing render theme', ja: 'テーマを読み込み中', ko: '테마 가져오는 중', fr: 'Import du thème', de: 'Theme wird importiert', es: 'Importando tema', it: 'Importazione tema' },
  '已匯入主題風格': { en: 'Render theme imported', ja: 'テーマを読み込みました', ko: '테마를 가져왔습니다', fr: 'Thème importé', de: 'Theme importiert', es: 'Tema importado', it: 'Tema importato' },
  '已移除主題風格': { en: 'Render theme removed', ja: 'テーマを削除しました', ko: '테마를 삭제했습니다', fr: 'Thème supprimé', de: 'Theme entfernt', es: 'Tema eliminado', it: 'Tema rimosso' },
  '離線導航路網': { en: 'Offline routing data', ja: 'オフライン経路データ', ko: '오프라인 경로 데이터', fr: 'Données de routage hors ligne', de: 'Offline-Routingdaten', es: 'Datos de ruta offline', it: 'Dati percorso offline' },
  '離線導航路網僅支援 Android App': { en: 'Offline routing is Android App only', ja: 'オフライン経路探索は Android 版のみ対応', ko: '오프라인 경로는 Android 앱만 지원', fr: 'Routage hors ligne : Android uniquement', de: 'Offline-Routing nur in Android-App', es: 'Ruta offline solo en app Android', it: 'Percorsi offline solo su Android' },
  '匯入路網': { en: 'Import .rd5', ja: '経路読込', ko: '경로 가져오기', fr: 'Importer .rd5', de: '.rd5 import.', es: 'Importar .rd5', it: 'Importa .rd5' },
  '匯入 BRouter .rd5 離線路網': { en: 'Import BRouter .rd5 segment', ja: 'BRouter .rd5 を読み込む', ko: 'BRouter .rd5 가져오기', fr: 'Importer segment BRouter .rd5', de: 'BRouter-.rd5 importieren', es: 'Importar BRouter .rd5', it: 'Importa BRouter .rd5' },
  '尚無離線導航路網': { en: 'No offline routing segments', ja: 'オフライン経路データなし', ko: '오프라인 경로 데이터 없음', fr: 'Aucun segment hors ligne', de: 'Keine Offline-Segmente', es: 'Sin segmentos offline', it: 'Nessun segmento offline' },
  '已匯入離線路網': { en: 'Routing segment imported', ja: '経路データを読み込みました', ko: '경로 데이터 가져옴', fr: 'Segment importé', de: 'Segment importiert', es: 'Segmento importado', it: 'Segmento importato' },
  '離線路網匯入失敗': { en: 'Routing segment import failed', ja: '経路データ読込失敗', ko: '경로 데이터 가져오기 실패', fr: 'Échec d’import du segment', de: 'Segment-Import fehlgeschlagen', es: 'Error al importar segmento', it: 'Importazione segmento fallita' },
  '已移除離線路網': { en: 'Routing segment removed', ja: '経路データを削除しました', ko: '경로 데이터 삭제됨', fr: 'Segment supprimé', de: 'Segment entfernt', es: 'Segmento eliminado', it: 'Segmento rimosso' },
  '移除離線路網失敗': { en: 'Failed to remove segment', ja: '経路データ削除失敗', ko: '경로 데이터 삭제 실패', fr: 'Échec de suppression', de: 'Löschen fehlgeschlagen', es: 'Error al eliminar', it: 'Rimozione fallita' },
  '移除此離線路網': { en: 'Remove routing segment', ja: 'この経路データを削除', ko: '이 경로 데이터 삭제', fr: 'Supprimer ce segment', de: 'Segment entfernen', es: 'Eliminar segmento', it: 'Rimuovi segmento' },
  'BRouter 路網': { en: 'BRouter data', ja: 'BRouter データ', ko: 'BRouter 데이터', fr: 'BRouter', de: 'BRouter-Daten', es: 'BRouter', it: 'BRouter' },
  '下載 BRouter .rd5 離線路網檔': { en: 'Download BRouter .rd5 files', ja: 'BRouter .rd5 を取得', ko: 'BRouter .rd5 다운로드', fr: 'Télécharger BRouter .rd5', de: 'BRouter-.rd5 laden', es: 'Descargar BRouter .rd5', it: 'Scarica BRouter .rd5' },
  '台灣 E120_N20/N25': { en: 'Taiwan E120_N20/N25', ja: '台湾 E120_N20/N25', ko: '대만 E120_N20/N25', fr: 'Taïwan E120_N20/N25', de: 'Taiwan E120_N20/N25', es: 'Taiwán E120_N20/N25', it: 'Taiwan E120_N20/N25' },
  '下載 .map 圖資後,用下方「匯入底圖」載入': { en: 'After downloading a .map file, load it with "Import base map" below', ja: '.map ファイルをダウンロード後、下の「地図をインポート」で読み込みます', ko: '.map 파일을 내려받은 뒤 아래 "베이스맵 가져오기"로 불러오세요', fr: 'Après avoir téléchargé un fichier .map, chargez-le avec « Importer la carte » ci-dessous', de: 'Nach dem Download einer .map-Datei unten mit „Karte importieren“ laden', es: 'Tras descargar un archivo .map, cárgalo con "Importar mapa base" abajo', it: 'Dopo aver scaricato un file .map, caricalo con "Importa mappa" qui sotto' },
  '魯地圖': { en: 'Rudy Map', ja: 'Rudy Map', ko: 'Rudy Map', fr: 'Rudy Map', de: 'Rudy Map', es: 'Rudy Map', it: 'Rudy Map' },
  '台灣': { en: 'Taiwan', ja: '台湾', ko: '대만', fr: 'Taïwan', de: 'Taiwan', es: 'Taiwán', it: 'Taiwan' },
  '世界': { en: 'World', ja: '世界', ko: '세계', fr: 'Monde', de: 'Welt', es: 'Mundo', it: 'Mondo' },
  '下載魯地圖離線圖資（台灣）': { en: 'Download Rudy Map offline maps (Taiwan)', ja: 'Rudy Map のオフライン地図をダウンロード（台湾）', ko: 'Rudy Map 오프라인 지도 다운로드 (대만)', fr: 'Télécharger les cartes hors ligne Rudy Map (Taïwan)', de: 'Rudy Map Offline-Karten herunterladen (Taiwan)', es: 'Descargar mapas offline de Rudy Map (Taiwán)', it: 'Scarica le mappe offline di Rudy Map (Taiwan)' },
  '下載 OpenAndroMaps 離線圖資（世界地圖）': { en: 'Download OpenAndroMaps offline maps (worldwide)', ja: 'OpenAndroMaps のオフライン地図をダウンロード（世界）', ko: 'OpenAndroMaps 오프라인 지도 다운로드 (세계)', fr: 'Télécharger les cartes hors ligne OpenAndroMaps (monde)', de: 'OpenAndroMaps Offline-Karten herunterladen (weltweit)', es: 'Descargar mapas offline de OpenAndroMaps (mundial)', it: 'Scarica le mappe offline di OpenAndroMaps (mondiale)' },
  '開啟下載頁面失敗': { en: 'Failed to open download page', ja: 'ダウンロードページを開けませんでした', ko: '다운로드 페이지를 열지 못했습니다', fr: 'Impossible d’ouvrir la page de téléchargement', de: 'Download-Seite konnte nicht geöffnet werden', es: 'No se pudo abrir la página de descarga', it: 'Impossibile aprire la pagina di download' },
  '查無結果': { en: 'No results', ja: '結果がありません', ko: '결과 없음', fr: 'Aucun résultat', de: 'Keine Ergebnisse', es: 'Sin resultados', it: 'Nessun risultato' },
  '搜尋中…': { en: 'Searching…', ja: '検索中…', ko: '검색 중…', fr: 'Recherche…', de: 'Suche…', es: 'Buscando…', it: 'Ricerca…' },
  '搜尋失敗,請稍後再試': { en: 'Search failed. Please try again later.', ja: '検索に失敗しました。後でもう一度お試しください。', ko: '검색에 실패했습니다. 잠시 후 다시 시도하세요.', fr: 'La recherche a échoué. Réessayez plus tard.', de: 'Suche fehlgeschlagen. Bitte später erneut versuchen.', es: 'La búsqueda falló. Inténtalo más tarde.', it: 'Ricerca non riuscita. Riprova più tardi.' },
  '+ 航點': { en: '+ Waypoint', ja: '+ ウェイポイント', ko: '+ 웨이포인트', fr: '+ Waypoint', de: '+ Wegpunkt', es: '+ Waypoint', it: '+ Waypoint' },
  '加入為航點': { en: 'Add as waypoint', ja: 'ウェイポイントとして追加', ko: '웨이포인트로 추가', fr: 'Ajouter comme waypoint', de: 'Als Wegpunkt hinzufügen', es: 'Añadir como waypoint', it: 'Aggiungi come waypoint' },
  '起點': { en: 'Start', ja: '開始点', ko: '출발점', fr: 'Départ', de: 'Start', es: 'Inicio', it: 'Partenza' },
  '終點': { en: 'Finish', ja: '終点', ko: '도착점', fr: 'Arrivée', de: 'Ziel', es: 'Final', it: 'Arrivo' },
  '中點': { en: 'Midpoint', ja: '中間点', ko: '중간점', fr: 'Milieu', de: 'Mitte', es: 'Punto medio', it: 'Punto medio' },
  '回程': { en: 'Return', ja: '復路', ko: '돌아가는 길', fr: 'Retour', de: 'Rückweg', es: 'Regreso', it: 'Ritorno' },
  '未命名路線': { en: 'Untitled route', ja: '無題のルート', ko: '이름 없는 루트', fr: 'Itinéraire sans nom', de: 'Unbenannte Route', es: 'Ruta sin título', it: 'Percorso senza nome' },
  '路線': { en: 'Route', ja: 'ルート', ko: '루트', fr: 'Itinéraire', de: 'Route', es: 'Ruta', it: 'Percorso' },
  '最佳': { en: 'Best', ja: '最適', ko: '최적', fr: 'Meilleur', de: 'Beste', es: 'Mejor', it: 'Migliore' },
  '溫度': { en: 'Temperature', ja: '気温', ko: '기온', fr: 'Température', de: 'Temperatur', es: 'Temperatura', it: 'Temperatura' },
  '雨量': { en: 'Rainfall', ja: '雨量', ko: '강수량', fr: 'Pluie', de: 'Niederschlag', es: 'Lluvia', it: 'Pioggia' },
  '降雨機率': { en: 'Rain chance', ja: '降水確率', ko: '강수 확률', fr: 'Probabilité de pluie', de: 'Regenwahrscheinlichkeit', es: 'Probabilidad de lluvia', it: 'Probabilità pioggia' },
  '最高溫': { en: 'High temp', ja: '最高気温', ko: '최고 기온', fr: 'Temp. max', de: 'Höchsttemp.', es: 'Temp. máx.', it: 'Temp. max' },
  '最低溫': { en: 'Low temp', ja: '最低気温', ko: '최저 기온', fr: 'Temp. min', de: 'Tiefsttemp.', es: 'Temp. mín.', it: 'Temp. min' },
  '體感溫度': { en: 'Feels like', ja: '体感温度', ko: '체감 온도', fr: 'Ressenti', de: 'Gefühlt', es: 'Sensación térmica', it: 'Percepita' },
  '濕度': { en: 'Humidity', ja: '湿度', ko: '습도', fr: 'Humidité', de: 'Luftfeuchte', es: 'Humedad', it: 'Umidità' },
  '露點': { en: 'Dew point', ja: '露点', ko: '이슬점', fr: 'Point de rosée', de: 'Taupunkt', es: 'Punto de rocío', it: 'Punto di rugiada' },
  '雲量': { en: 'Cloud cover', ja: '雲量', ko: '운량', fr: 'Nébulosité', de: 'Bewölkung', es: 'Nubosidad', it: 'Copertura nuvolosa' },
  '風速': { en: 'Wind speed', ja: '風速', ko: '풍속', fr: 'Vent', de: 'Wind', es: 'Viento', it: 'Vento' },
  '陣風': { en: 'Gusts', ja: '突風', ko: '돌풍', fr: 'Rafales', de: 'Böen', es: 'Rachas', it: 'Raffiche' },
  '能見度': { en: 'Visibility', ja: '視程', ko: '가시거리', fr: 'Visibilité', de: 'Sichtweite', es: 'Visibilidad', it: 'Visibilità' },
  '日照': { en: 'Sunshine', ja: '日照', ko: '일조', fr: 'Ensoleillement', de: 'Sonnenschein', es: 'Sol', it: 'Soleggiamento' },
  '輻射': { en: 'Radiation', ja: '日射量', ko: '복사량', fr: 'Rayonnement', de: 'Strahlung', es: 'Radiación', it: 'Radiazione' },
  '日出': { en: 'Sunrise', ja: '日の出', ko: '일출', fr: 'Lever du soleil', de: 'Sonnenaufgang', es: 'Amanecer', it: 'Alba' },
  '日落': { en: 'Sunset', ja: '日の入り', ko: '일몰', fr: 'Coucher du soleil', de: 'Sonnenuntergang', es: 'Atardecer', it: 'Tramonto' },
  '海拔': { en: 'Elevation', ja: '標高', ko: '고도', fr: 'Altitude', de: 'Höhe', es: 'Altitud', it: 'Quota' },
  '已復原': { en: 'Undone', ja: '元に戻しました', ko: '실행 취소됨', fr: 'Annulé', de: 'Rückgängig gemacht', es: 'Deshecho', it: 'Annullato' },
  '已取消復原': { en: 'Redone', ja: 'やり直しました', ko: '다시 실행됨', fr: 'Rétabli', de: 'Wiederhergestellt', es: 'Rehecho', it: 'Ripetuto' },
  '已設為航點': { en: 'Set as waypoint', ja: 'ウェイポイントに設定しました', ko: '웨이포인트로 설정됨', fr: 'Défini comme waypoint', de: 'Als Wegpunkt gesetzt', es: 'Definido como waypoint', it: 'Impostato come waypoint' },
  '複製失敗': { en: 'Copy failed', ja: 'コピーに失敗しました', ko: '복사 실패', fr: 'Échec de la copie', de: 'Kopieren fehlgeschlagen', es: 'Error al copiar', it: 'Copia non riuscita' },
  '已清除 GPS 游標': { en: 'GPS cursor cleared', ja: 'GPSカーソルを消去しました', ko: 'GPS 커서 지움', fr: 'Curseur GPS effacé', de: 'GPS-Cursor gelöscht', es: 'Cursor GPS borrado', it: 'Cursore GPS cancellato' },
  '請選擇 GPX 或 KML 軌跡': { en: 'Choose GPX or KML tracks', ja: 'GPXまたはKML軌跡を選択してください', ko: 'GPX 또는 KML 트랙을 선택하세요', fr: 'Choisissez des traces GPX ou KML', de: 'GPX- oder KML-Tracks wählen', es: 'Elige tracks GPX o KML', it: 'Scegli tracce GPX o KML' },
  '最多只能保留 5 條校正軌跡': { en: 'You can keep up to 5 calibration tracks', ja: '補正軌跡は最大5本までです', ko: '보정 트랙은 최대 5개까지 보관할 수 있습니다', fr: 'Vous pouvez conserver jusqu’à 5 traces de calibration', de: 'Bis zu 5 Kalibrier-Tracks möglich', es: 'Puedes conservar hasta 5 tracks de calibración', it: 'Puoi conservare fino a 5 tracce di calibrazione' },
  '已達 5 條上限，只載入前幾條軌跡': { en: 'Limit is 5 tracks; only the first tracks were loaded', ja: '上限は5本です。先頭の軌跡のみ読み込みました', ko: '최대 5개까지 가능하여 앞의 트랙만 불러왔습니다', fr: 'Limite de 5 traces ; seules les premières ont été chargées', de: 'Limit 5 Tracks; nur die ersten wurden geladen', es: 'Límite de 5 tracks; solo se cargaron los primeros', it: 'Limite di 5 tracce; caricate solo le prime' },
  '請先為至少一條校正軌跡輸入實際耗時': { en: 'Enter actual time for at least one calibration track', ja: '少なくとも1本の補正軌跡に実際の所要時間を入力してください', ko: '보정 트랙 하나 이상에 실제 소요 시간을 입력하세요', fr: 'Saisissez le temps réel pour au moins une trace', de: 'Für mindestens einen Kalibrier-Track die tatsächliche Zeit eingeben', es: 'Introduce el tiempo real de al menos un track de calibración', it: 'Inserisci il tempo reale per almeno una traccia di calibrazione' },
  '未選取任何操作目標 (主航點 / 副航點)': { en: 'No targets selected (main / secondary waypoints)', ja: '対象が選択されていません（主要 / 副ウェイポイント）', ko: '선택된 대상이 없습니다 (주요 / 보조 웨이포인트)', fr: 'Aucune cible sélectionnée (waypoints principaux / secondaires)', de: 'Keine Ziele ausgewählt (Haupt- / Neben-Wegpunkte)', es: 'No hay objetivos seleccionados (principales / secundarios)', it: 'Nessun obiettivo selezionato (principali / secondari)' },
  '未選取任何操作目標': { en: 'No targets selected', ja: '対象が選択されていません', ko: '선택된 대상이 없습니다', fr: 'Aucune cible sélectionnée', de: 'Keine Ziele ausgewählt', es: 'No hay objetivos seleccionados', it: 'Nessun obiettivo selezionato' },
  '正在定位...': { en: 'Locating...', ja: '現在地を取得中...', ko: '위치 확인 중...', fr: 'Localisation...', de: 'Standort wird ermittelt...', es: 'Localizando...', it: 'Localizzazione...' },
  '正在載入外部檔案...': { en: 'Loading external file...', ja: '外部ファイルを読み込み中...', ko: '외부 파일을 불러오는 중...', fr: 'Chargement du fichier externe...', de: 'Externe Datei wird geladen...', es: 'Cargando archivo externo...', it: 'Caricamento file esterno...' },
  '重新規劃路線中…': { en: 'Replanning route…', ja: 'ルートを再計算中…', ko: '루트 다시 계획 중…', fr: 'Replanification de l’itinéraire…', de: 'Route wird neu geplant…', es: 'Replanificando ruta…', it: 'Ricalcolo percorso…' },
  '航點已反向排序，重新規劃路線中…': { en: 'Waypoints reversed. Replanning route…', ja: 'ウェイポイントを逆順にしました。ルートを再計算中…', ko: '웨이포인트를 역순으로 정렬했습니다. 경로를 다시 계획 중…', fr: 'Waypoints inversés. Replanification…', de: 'Wegpunkte umgekehrt. Route wird neu geplant…', es: 'Waypoints invertidos. Replanificando ruta…', it: 'Waypoint invertiti. Ricalcolo percorso…' },
  '請至少勾選一項離線地圖包內容': { en: 'Select at least one map pack item', ja: '地図パック内容を少なくとも1つ選択してください', ko: '지도 팩 항목을 하나 이상 선택하세요', fr: 'Sélectionnez au moins un élément du pack', de: 'Mindestens einen Kartenpaket-Inhalt wählen', es: 'Selecciona al menos un elemento del paquete', it: 'Seleziona almeno un elemento del pacchetto' },
  '至少需勾選一項': { en: 'Select at least one item', ja: '少なくとも1つ選択してください', ko: '하나 이상 선택하세요', fr: 'Sélectionnez au moins un élément', de: 'Mindestens ein Element wählen', es: 'Selecciona al menos un elemento', it: 'Seleziona almeno un elemento' },
  '此圖層暫不支援離線圖磚匯出': { en: 'This layer does not currently support offline tile export', ja: 'このレイヤーは現在オフラインタイルの書き出しに対応していません', ko: '이 레이어는 현재 오프라인 타일 내보내기를 지원하지 않습니다', fr: 'Cette couche ne prend pas encore en charge l’export de tuiles hors ligne', de: 'Dieser Layer unterstützt derzeit keinen Offline-Kachelexport', es: 'Esta capa aún no admite la exportación de teselas offline', it: 'Questo layer al momento non supporta l’esportazione di tile offline' },
  '匯出失敗': { en: 'Export failed', ja: '書き出しに失敗しました', ko: '내보내기 실패', fr: 'Échec de l’export', de: 'Export fehlgeschlagen', es: 'Error al exportar', it: 'Esportazione non riuscita' },
  '檔案解析失敗': { en: 'File parsing failed', ja: 'ファイル解析に失敗しました', ko: '파일 파싱 실패', fr: 'Échec de l’analyse du fichier', de: 'Datei konnte nicht gelesen werden', es: 'Error al analizar el archivo', it: 'Analisi file non riuscita' },
  '路線還原失敗': { en: 'Route restore failed', ja: 'ルート復元に失敗しました', ko: '루트 복원 실패', fr: 'Échec de la restauration', de: 'Route konnte nicht wiederhergestellt werden', es: 'Error al restaurar la ruta', it: 'Ripristino percorso non riuscito' },
  '匯入失敗': { en: 'Import failed', ja: 'インポートに失敗しました', ko: '가져오기 실패', fr: 'Échec de l’import', de: 'Import fehlgeschlagen', es: 'Error al importar', it: 'Importazione non riuscita' },
  '匯出路線/圖磚前請先建立路線': { en: 'Create a route before exporting route data or tiles', ja: 'ルートやタイルを書き出す前にルートを作成してください', ko: '루트/타일을 내보내기 전에 먼저 루트를 만드세요', fr: 'Créez un itinéraire avant d’exporter la route ou les tuiles', de: 'Vor dem Export von Route/Kacheln zuerst eine Route erstellen', es: 'Crea una ruta antes de exportar ruta o teselas', it: 'Crea un percorso prima di esportare percorso o tile' },
  '最愛資料無效': { en: 'Favorite data is invalid', ja: 'お気に入りデータが無効です', ko: '즐겨찾기 데이터가 유효하지 않습니다', fr: 'Favori invalide', de: 'Favoritendaten ungültig', es: 'Datos de favorito no válidos', it: 'Dati preferito non validi' },
  '已刪除': { en: 'Deleted', ja: '削除しました', ko: '삭제됨', fr: 'Supprimé', de: 'Gelöscht', es: 'Eliminado', it: 'Eliminato' },
  '至少需 2 個航點才能加入最愛': { en: 'At least 2 waypoints are required to add a favorite', ja: 'お気に入りに追加するには少なくとも2つのウェイポイントが必要です', ko: '즐겨찾기에 추가하려면 웨이포인트가 최소 2개 필요합니다', fr: 'Au moins 2 waypoints sont nécessaires pour ajouter un favori', de: 'Mindestens 2 Wegpunkte zum Favorisieren erforderlich', es: 'Se necesitan al menos 2 waypoints para añadir a favoritos', it: 'Servono almeno 2 waypoint per aggiungere ai preferiti' },
  '至少需 2 個航點才能反向重新規劃': { en: 'At least 2 waypoints are required to reverse and replan', ja: '逆順で再計算するには少なくとも2つのウェイポイントが必要です', ko: '역순 재계획에는 웨이포인트가 최소 2개 필요합니다', fr: 'Au moins 2 waypoints sont nécessaires pour inverser et replanifier', de: 'Mindestens 2 Wegpunkte zum Umkehren und Neuplanen erforderlich', es: 'Se necesitan al menos 2 waypoints para invertir y replanificar', it: 'Servono almeno 2 waypoint per invertire e ricalcolare' },
  '已加入我的最愛': { en: 'Added to favorites', ja: 'お気に入りに追加しました', ko: '즐겨찾기에 추가됨', fr: 'Ajouté aux favoris', de: 'Zu Favoriten hinzugefügt', es: 'Añadido a favoritos', it: 'Aggiunto ai preferiti' },
  '已取代最愛': { en: 'Favorite replaced', ja: 'お気に入りを置き換えました', ko: '즐겨찾기 교체됨', fr: 'Favori remplacé', de: 'Favorit ersetzt', es: 'Favorito reemplazado', it: 'Preferito sostituito' },
  '不支援的檔案格式': { en: 'Unsupported file format', ja: '未対応のファイル形式', ko: '지원되지 않는 파일 형식', fr: 'Format de fichier non pris en charge', de: 'Nicht unterstütztes Dateiformat', es: 'Formato de archivo no compatible', it: 'Formato file non supportato' },
  '已清除個人配速校正': { en: 'Personal pace calibration cleared', ja: '個人ペース補正を消去しました', ko: '개인 페이스 보정을 지웠습니다', fr: 'Calibration personnelle effacée', de: 'Persönliche Tempo-Kalibrierung gelöscht', es: 'Calibración personal borrada', it: 'Calibrazione personale cancellata' },
  '請先建立路線': { en: 'Create a route first', ja: '先にルートを作成してください', ko: '먼저 루트를 만드세요', fr: 'Créez d’abord un itinéraire', de: 'Erstellen Sie zuerst eine Route', es: 'Crea primero una ruta', it: 'Crea prima un percorso' },
  '路線已清除': { en: 'Route cleared', ja: 'ルートを消去しました', ko: '루트가 지워졌습니다', fr: 'Itinéraire effacé', de: 'Route gelöscht', es: 'Ruta borrada', it: 'Percorso cancellato' },
  '規劃最佳路徑中...': { en: 'Planning best route...', ja: '最適ルートを計画中...', ko: '최적 루트 계획 중...', fr: 'Planification du meilleur itinéraire...', de: 'Beste Route wird geplant...', es: 'Planificando mejor ruta...', it: 'Pianificazione percorso migliore...' },
  '找不到合適路徑': { en: 'No suitable route found', ja: '適切なルートが見つかりません', ko: '적합한 루트를 찾을 수 없습니다', fr: 'Aucun itinéraire adapté', de: 'Keine passende Route gefunden', es: 'No se encontró una ruta adecuada', it: 'Nessun percorso adatto trovato' },
  '路徑計算失敗': { en: 'Route calculation failed', ja: 'ルート計算に失敗しました', ko: '루트 계산 실패', fr: 'Échec du calcul d’itinéraire', de: 'Routenberechnung fehlgeschlagen', es: 'Error al calcular la ruta', it: 'Calcolo percorso non riuscito' },
  '天氣資訊已更新': { en: 'Weather updated', ja: '天気情報を更新しました', ko: '날씨 정보 업데이트됨', fr: 'Météo mise à jour', de: 'Wetter aktualisiert', es: 'Tiempo actualizado', it: 'Meteo aggiornato' },
  '已加入航點': { en: 'Waypoint added', ja: 'ウェイポイントを追加しました', ko: '웨이포인트 추가됨', fr: 'Waypoint ajouté', de: 'Wegpunkt hinzugefügt', es: 'Waypoint añadido', it: 'Waypoint aggiunto' },
  '語言': { en: 'Language', ja: '言語', ko: '언어', fr: 'Langue', de: 'Sprache', es: 'Idioma', it: 'Lingua' },

  // --- 魔法陣 (star tool) ---
  '魔法陣': { en: 'Magic circle', ja: '魔法陣', ko: '마법진', fr: 'Cercle magique', de: 'Zauberkreis', es: 'Círculo mágico', it: 'Cerchio magico' },
  '關閉魔法陣': { en: 'Close magic circle', ja: '魔法陣を閉じる', ko: '마법진 닫기', fr: 'Fermer le cercle magique', de: 'Zauberkreis schließen', es: 'Cerrar círculo mágico', it: 'Chiudi cerchio magico' },
  '設定中心與半徑，從周邊地標找出可構成星形的組合': { en: 'Set a centre and radius, then find nearby landmarks that form a star', ja: '中心と半径を設定し、星形を構成できる周辺のランドマークを探します', ko: '중심과 반경을 설정해 별 모양을 이루는 주변 랜드마크를 찾습니다', fr: 'Définissez un centre et un rayon, puis trouvez les lieux formant une étoile', de: 'Zentrum und Radius festlegen und Orte finden, die einen Stern bilden', es: 'Define un centro y un radio y busca lugares que formen una estrella', it: 'Imposta centro e raggio e trova luoghi che formano una stella' },
  '搜索中心': { en: 'Search centre', ja: '検索の中心', ko: '검색 중심', fr: 'Centre de recherche', de: 'Suchzentrum', es: 'Centro de búsqueda', it: 'Centro di ricerca' },
  '地標、地址或座標': { en: 'Landmark, address or coordinates', ja: 'ランドマーク・住所・座標', ko: '랜드마크, 주소 또는 좌표', fr: 'Lieu, adresse ou coordonnées', de: 'Ort, Adresse oder Koordinaten', es: 'Lugar, dirección o coordenadas', it: 'Luogo, indirizzo o coordinate' },
  '搜尋地點': { en: 'Search place', ja: '地点を検索', ko: '장소 검색', fr: 'Rechercher un lieu', de: 'Ort suchen', es: 'Buscar lugar', it: 'Cerca luogo' },
  '用最新航點': { en: 'Use latest waypoint', ja: '最新ウェイポイントを使う', ko: '최신 웨이포인트 사용', fr: 'Utiliser le dernier waypoint', de: 'Neuesten Wegpunkt verwenden', es: 'Usar el último waypoint', it: 'Usa l’ultimo waypoint' },
  '用地圖中心': { en: 'Use map centre', ja: '地図の中心を使う', ko: '지도 중심 사용', fr: 'Utiliser le centre de la carte', de: 'Kartenmitte verwenden', es: 'Usar el centro del mapa', it: 'Usa il centro della mappa' },
  '地點搜尋結果': { en: 'Place search results', ja: '地点検索の結果', ko: '장소 검색 결과', fr: 'Résultats de recherche', de: 'Ortssuchergebnisse', es: 'Resultados de búsqueda', it: 'Risultati della ricerca' },
  '尚未設定中心': { en: 'No centre set yet', ja: '中心が未設定です', ko: '중심이 설정되지 않았습니다', fr: 'Aucun centre défini', de: 'Kein Zentrum festgelegt', es: 'Centro sin definir', it: 'Nessun centro impostato' },
  '最新航點': { en: 'Latest waypoint', ja: '最新ウェイポイント', ko: '최신 웨이포인트', fr: 'Dernier waypoint', de: 'Neuester Wegpunkt', es: 'Último waypoint', it: 'Ultimo waypoint' },
  '最新座標': { en: 'Latest coordinate', ja: '最新座標', ko: '최신 좌표', fr: 'Dernière coordonnée', de: 'Neueste Koordinate', es: 'Última coordenada', it: 'Ultima coordinata' },
  '地圖中心': { en: 'Map centre', ja: '地図の中心', ko: '지도 중심', fr: 'Centre de la carte', de: 'Kartenmitte', es: 'Centro del mapa', it: 'Centro della mappa' },
  '尚未建立任何航點': { en: 'No waypoints created yet', ja: 'ウェイポイントがまだ作成されていません', ko: '아직 생성된 웨이포인트가 없습니다', fr: 'Aucun waypoint créé', de: 'Noch keine Wegpunkte erstellt', es: 'Aún no se han creado waypoints', it: 'Nessun waypoint ancora creato' },
  '內半徑': { en: 'Inner radius', ja: '内半径', ko: '내부 반경', fr: 'Rayon intérieur', de: 'Innenradius', es: 'Radio interior', it: 'Raggio interno' },
  '外半徑': { en: 'Outer radius', ja: '外半径', ko: '외부 반경', fr: 'Rayon extérieur', de: 'Außenradius', es: 'Radio exterior', it: 'Raggio esterno' },
  '星形模式': { en: 'Star pattern', ja: '星形モード', ko: '별 모양 모드', fr: 'Motif d’étoile', de: 'Sternmuster', es: 'Patrón de estrella', it: 'Motivo a stella' },
  '魔法陣形體': { en: 'Circle geometry', ja: '魔法陣の形', ko: '마법진 형태', fr: 'Géométrie du cercle', de: 'Kreisgeometrie', es: 'Geometría del círculo', it: 'Geometria del cerchio' },
  '數值': { en: 'Value', ja: '数値', ko: '값', fr: 'Valeur', de: 'Wert', es: 'Valor', it: 'Valore' },
  '元素': { en: 'Element', ja: '元素', ko: '원소', fr: 'Élément', de: 'Element', es: 'Elemento', it: 'Elemento' },
  '目標類別': { en: 'Target categories', ja: '対象カテゴリ', ko: '대상 카테고리', fr: 'Catégories cibles', de: 'Zielkategorien', es: 'Categorías objetivo', it: 'Categorie target' },
  '進階參數': { en: 'Advanced', ja: '詳細設定', ko: '고급 설정', fr: 'Paramètres avancés', de: 'Erweitert', es: 'Avanzado', it: 'Avanzate' },
  '搜尋策略': { en: 'Search strategy', ja: '探索方式', ko: '검색 전략', fr: 'Stratégie de recherche', de: 'Suchstrategie', es: 'Estrategia de búsqueda', it: 'Strategia di ricerca' },
  '星圖錨點 (極速)': { en: 'Plate Solving (Fast)', ja: '星図アンカー (高速)', ko: '성도 앵커 (초고속)', fr: 'Plate Solving (Rapide)', de: 'Plate Solving (Schnell)', es: 'Plate Solving (Rápido)', it: 'Plate Solving (Veloce)' },
  '蜂巢': { en: 'Honeycomb', ja: 'ハニカム', ko: '벌집', fr: 'Nid d’abeille', de: 'Wabe', es: 'Panal', it: 'Alveare' },
  '角度': { en: 'Angular', ja: '角度', ko: '각도', fr: 'Angulaire', de: 'Winkel', es: 'Angular', it: 'Angolare' },
  '角度容差': { en: 'Angle tolerance', ja: '角度の許容差', ko: '각도 허용치', fr: 'Tolérance angulaire', de: 'Winkeltoleranz', es: 'Tolerancia angular', it: 'Tolleranza angolare' },
  '旋轉步進': { en: 'Rotation step', ja: '回転ステップ', ko: '회전 단계', fr: 'Pas de rotation', de: 'Drehschritt', es: 'Paso de rotación', it: 'Passo di rotazione' },
  '每角候選數': { en: 'Candidates per corner', ja: '頂点ごとの候補数', ko: '꼭짓점당 후보 수', fr: 'Candidats par sommet', de: 'Kandidaten pro Ecke', es: 'Candidatos por vértice', it: 'Candidati per vertice' },
  '蜂巢格半徑': { en: 'Honeycomb cell radius', ja: 'ハニカムセル半径', ko: '벌집 셀 반경', fr: 'Rayon de cellule', de: 'Wabenzellenradius', es: 'Radio de celda', it: 'Raggio della cella' },
  '搜尋並繪製': { en: 'Search & draw', ja: '検索して描画', ko: '검색 후 그리기', fr: 'Rechercher et tracer', de: 'Suchen & zeichnen', es: 'Buscar y dibujar', it: 'Cerca e disegna' },
  '帶入路線規劃': { en: 'Send to route planning', ja: 'ルート計画に取り込む', ko: '경로 계획으로 보내기', fr: 'Envoyer vers l’itinéraire', de: 'In Routenplanung übernehmen', es: 'Enviar a planificación de ruta', it: 'Invia alla pianificazione' },
  '上一個結果': { en: 'Previous result', ja: '前の結果', ko: '이전 결과', fr: 'Résultat précédent', de: 'Vorheriges Ergebnis', es: 'Resultado anterior', it: 'Risultato precedente' },
  '下一個結果': { en: 'Next result', ja: '次の結果', ko: '다음 결과', fr: 'Résultat suivant', de: 'Nächstes Ergebnis', es: 'Resultado siguiente', it: 'Risultato successivo' },
  '倒轉': { en: 'Reverse', ja: '逆再生', ko: '되감기', fr: 'Inverser', de: 'Rückwärts', es: 'Invertir', it: 'Inverti' },
  '播放': { en: 'Play', ja: '再生', ko: '재생', fr: 'Lecture', de: 'Abspielen', es: 'Reproducir', it: 'Riproduci' },
  '播放速度': { en: 'Playback speed', ja: '再生速度', ko: '재생 속도', fr: 'Vitesse de lecture', de: 'Wiedergabegeschwindigkeit', es: 'Velocidad de reproducción', it: 'Velocità di riproduzione' },
  '倒轉魔法陣動畫': { en: 'Reverse magic circle animation', ja: '魔法陣アニメを逆再生', ko: '마법진 애니메이션 되감기', fr: 'Inverser l’animation du cercle', de: 'Zauberkreis-Animation rückwärts', es: 'Invertir la animación del círculo', it: 'Inverti l’animazione del cerchio' },
  '播放魔法陣動畫': { en: 'Play magic circle animation', ja: '魔法陣アニメを再生', ko: '마법진 애니메이션 재생', fr: 'Lire l’animation du cercle', de: 'Zauberkreis-Animation abspielen', es: 'Reproducir la animación del círculo', it: 'Riproduci l’animazione del cerchio' },
  '取得地標': { en: 'Fetching landmarks', ja: 'ランドマークを取得中', ko: '랜드마크 가져오는 중', fr: 'Récupération des lieux', de: 'Orte werden geladen', es: 'Obteniendo lugares', it: 'Recupero luoghi' },
  '魔法陣搜尋中': { en: 'Searching for a magic circle', ja: '魔法陣を探索中', ko: '마법진 검색 중', fr: 'Recherche du cercle magique', de: 'Zauberkreis wird gesucht', es: 'Buscando círculo mágico', it: 'Ricerca del cerchio magico' },
  '星形': { en: 'Star', ja: '星形', ko: '별 모양', fr: 'Étoile', de: 'Stern', es: 'Estrella', it: 'Stella' },
  '平均半徑': { en: 'Mean radius', ja: '平均半径', ko: '평균 반경', fr: 'Rayon moyen', de: 'Mittlerer Radius', es: 'Radio medio', it: 'Raggio medio' },
  '圓周誤差': { en: 'Radius deviation', ja: '半径のばらつき', ko: '반경 편차', fr: 'Écart de rayon', de: 'Radiusabweichung', es: 'Desviación del radio', it: 'Deviazione del raggio' },
  // NOT '角度誤差' — that key is already taken by 繪圖板's angle-tolerance
  // setting, and a second entry would silently override it.
  '角度偏差': { en: 'Angle error', ja: '角度誤差', ko: '각도 오차', fr: 'Erreur angulaire', de: 'Winkelfehler', es: 'Error angular', it: 'Errore angolare' },
  '中心偏移': { en: 'Centre offset', ja: '中心のずれ', ko: '중심 오프셋', fr: 'Décalage du centre', de: 'Zentrumsversatz', es: 'Desplazamiento del centro', it: 'Scostamento del centro' },
  '頂點': { en: 'Vertices', ja: '頂点', ko: '꼭짓점', fr: 'Sommets', de: 'Eckpunkte', es: 'Vértices', it: 'Vertici' },
  '瓣': { en: ' petals', ja: '弁', ko: '갈래', fr: ' pétales', de: ' Blätter', es: ' pétalos', it: ' petali' },

  // Star tool — notifications
  '請至少選擇一種目標類別': { en: 'Select at least one target category', ja: '対象カテゴリを1つ以上選んでください', ko: '대상 카테고리를 하나 이상 선택하세요', fr: 'Sélectionnez au moins une catégorie cible', de: 'Mindestens eine Zielkategorie wählen', es: 'Selecciona al menos una categoría', it: 'Seleziona almeno una categoria' },
  '請先設定搜索中心': { en: 'Set a search centre first', ja: '先に検索の中心を設定してください', ko: '먼저 검색 중심을 설정하세요', fr: 'Définissez d’abord un centre de recherche', de: 'Zuerst ein Suchzentrum festlegen', es: 'Define primero un centro de búsqueda', it: 'Imposta prima un centro di ricerca' },
  '請輸入地標、地址或座標': { en: 'Enter a landmark, address or coordinates', ja: 'ランドマーク・住所・座標を入力してください', ko: '랜드마크, 주소 또는 좌표를 입력하세요', fr: 'Saisissez un lieu, une adresse ou des coordonnées', de: 'Ort, Adresse oder Koordinaten eingeben', es: 'Introduce un lugar, dirección o coordenadas', it: 'Inserisci un luogo, indirizzo o coordinate' },
  '周邊地標不足以構成星形，請放大半徑或增加類別': { en: 'Not enough nearby landmarks to form a star — widen the radius or add categories', ja: '星形を作るにはランドマークが不足しています。半径を広げるかカテゴリを追加してください', ko: '별을 만들 랜드마크가 부족합니다. 반경을 넓히거나 카테고리를 추가하세요', fr: 'Pas assez de lieux pour former une étoile — élargissez le rayon ou ajoutez des catégories', de: 'Zu wenige Orte für einen Stern – Radius vergrößern oder Kategorien ergänzen', es: 'No hay suficientes lugares para formar una estrella: amplía el radio o añade categorías', it: 'Luoghi insufficienti per formare una stella: allarga il raggio o aggiungi categorie' },
  '找不到符合條件的星形組合，請放寬角度容差或半徑': { en: 'No matching star found — relax the angle tolerance or the radius', ja: '条件に合う星形が見つかりません。角度の許容差か半径を緩めてください', ko: '조건에 맞는 별을 찾지 못했습니다. 각도 허용치나 반경을 완화하세요', fr: 'Aucune étoile trouvée — assouplissez la tolérance angulaire ou le rayon', de: 'Kein passender Stern gefunden – Winkeltoleranz oder Radius lockern', es: 'No se encontró ninguna estrella: relaja la tolerancia angular o el radio', it: 'Nessuna stella trovata: allenta la tolleranza angolare o il raggio' },
  '地點搜尋失敗': { en: 'Place search failed', ja: '地点検索に失敗しました', ko: '장소 검색 실패', fr: 'Échec de la recherche de lieu', de: 'Ortssuche fehlgeschlagen', es: 'Error en la búsqueda de lugar', it: 'Ricerca del luogo non riuscita' },
  '魔法陣搜尋失敗': { en: 'Magic circle search failed', ja: '魔法陣の探索に失敗しました', ko: '마법진 검색 실패', fr: 'Échec de la recherche du cercle magique', de: 'Zauberkreis-Suche fehlgeschlagen', es: 'Error al buscar el círculo mágico', it: 'Ricerca del cerchio magico non riuscita' },
  '請先搜尋並繪製魔法陣': { en: 'Search and draw a magic circle first', ja: '先に魔法陣を検索して描画してください', ko: '먼저 마법진을 검색해 그리세요', fr: 'Recherchez et tracez d’abord un cercle magique', de: 'Zuerst einen Zauberkreis suchen und zeichnen', es: 'Primero busca y dibuja un círculo mágico', it: 'Prima cerca e disegna un cerchio magico' },
  '魔法陣頂點不足以規劃路線': { en: 'Not enough magic circle vertices to plan a route', ja: '魔法陣の頂点がルート計画に足りません', ko: '경로를 계획하기에 마법진 꼭짓점이 부족합니다', fr: 'Pas assez de sommets pour planifier un itinéraire', de: 'Zu wenige Eckpunkte für eine Routenplanung', es: 'Vértices insuficientes para planificar una ruta', it: 'Vertici insufficienti per pianificare un percorso' },
  '目前已有航點，帶入魔法陣會清除現有路線並重新規劃。要繼續嗎？': { en: 'There are already waypoints. Importing the magic circle clears the current route and re-plans it. Continue?', ja: '既にウェイポイントがあります。魔法陣を取り込むと現在のルートを消去して再計画します。続けますか？', ko: '이미 웨이포인트가 있습니다. 마법진을 가져오면 현재 경로를 지우고 다시 계획합니다. 계속할까요?', fr: 'Des waypoints existent déjà. Importer le cercle magique effacera l’itinéraire actuel et le recalculera. Continuer ?', de: 'Es sind bereits Wegpunkte vorhanden. Der Zauberkreis löscht die aktuelle Route und plant sie neu. Fortfahren?', es: 'Ya hay waypoints. Importar el círculo mágico borrará la ruta actual y la replanificará. ¿Continuar?', it: 'Ci sono già waypoint. Importare il cerchio magico cancella il percorso attuale e lo ripianifica. Continuare?' },
  '上一動': { en: 'Undo', ja: '元に戻す', ko: '실행 취소', fr: 'Annuler', de: 'Rückgängig', es: 'Deshacer', it: 'Annulla' },
  '下一動': { en: 'Redo', ja: 'やり直す', ko: '다시 실행', fr: 'Rétablir', de: 'Wiederholen', es: 'Rehacer', it: 'Ripeti' },
  '繪筆': { en: 'Pen', ja: 'ペン', ko: '펜', fr: 'Stylet', de: 'Stift', es: 'Lápiz', it: 'Penna' },
  '橡皮擦': { en: 'Eraser', ja: '消しゴム', ko: '지우개', fr: 'Gomme', de: 'Radierer', es: 'Borrador', it: 'Gomma' },

  // Star tool — star patterns and circle geometries
  '五芒星': { en: 'Pentagram', ja: '五芒星', ko: '오각별', fr: 'Pentagramme', de: 'Pentagramm', es: 'Pentagrama', it: 'Pentagramma' },
  '六芒星': { en: 'Hexagram', ja: '六芒星', ko: '육각별', fr: 'Hexagramme', de: 'Hexagramm', es: 'Hexagrama', it: 'Esagramma' },
  '七芒星': { en: 'Heptagram', ja: '七芒星', ko: '칠각별', fr: 'Heptagramme', de: 'Heptagramm', es: 'Heptagrama', it: 'Ettagramma' },
  '八芒星': { en: 'Octagram', ja: '八芒星', ko: '팔각별', fr: 'Octagramme', de: 'Oktagramm', es: 'Octagrama', it: 'Ottagramma' },
  '十字星': { en: 'Cross star', ja: '十字星', ko: '십자별', fr: 'Étoile en croix', de: 'Kreuzstern', es: 'Estrella en cruz', it: 'Stella a croce' },
  '八卦圖': { en: 'Bagua', ja: '八卦図', ko: '팔괘도', fr: 'Bagua', de: 'Bagua', es: 'Bagua', it: 'Bagua' },
  '星芒': { en: 'Star rays', ja: '星芒', ko: '별빛', fr: 'Rayons d’étoile', de: 'Sternstrahlen', es: 'Rayos de estrella', it: 'Raggi di stella' },
  '八卦陣': { en: 'Bagua array', ja: '八卦陣', ko: '팔괘진', fr: 'Formation Bagua', de: 'Bagua-Formation', es: 'Formación Bagua', it: 'Formazione Bagua' },
  '玫瑰曲線': { en: 'Rose curve', ja: 'バラ曲線', ko: '장미 곡선', fr: 'Courbe en rosace', de: 'Rosenkurve', es: 'Curva rosa', it: 'Curva a rosa' },
  'Sierpinski 三角形': { en: 'Sierpinski triangle', ja: 'シェルピンスキーの三角形', ko: '시에르핀스키 삼각형', fr: 'Triangle de Sierpiński', de: 'Sierpinski-Dreieck', es: 'Triángulo de Sierpiński', it: 'Triangolo di Sierpiński' },
  '星座': { en: 'Constellation', ja: '星座', ko: '별자리', fr: 'Constellation', de: 'Sternbild', es: 'Constelación', it: 'Costellazione' },

  // Star tool — the 16 element circles
  '金魔法陣': { en: 'Metal circle', ja: '金の魔法陣', ko: '금 마법진', fr: 'Cercle du métal', de: 'Metall-Zauberkreis', es: 'Círculo de metal', it: 'Cerchio del metallo' },
  '木魔法陣': { en: 'Wood circle', ja: '木の魔法陣', ko: '목 마법진', fr: 'Cercle du bois', de: 'Holz-Zauberkreis', es: 'Círculo de madera', it: 'Cerchio del legno' },
  '水魔法陣': { en: 'Water circle', ja: '水の魔法陣', ko: '수 마법진', fr: 'Cercle de l’eau', de: 'Wasser-Zauberkreis', es: 'Círculo de agua', it: 'Cerchio dell’acqua' },
  '火魔法陣': { en: 'Fire circle', ja: '火の魔法陣', ko: '화 마법진', fr: 'Cercle du feu', de: 'Feuer-Zauberkreis', es: 'Círculo de fuego', it: 'Cerchio del fuoco' },
  '土魔法陣': { en: 'Earth circle', ja: '土の魔法陣', ko: '토 마법진', fr: 'Cercle de la terre', de: 'Erd-Zauberkreis', es: 'Círculo de tierra', it: 'Cerchio della terra' },
  '冰魔法陣': { en: 'Ice circle', ja: '氷の魔法陣', ko: '얼음 마법진', fr: 'Cercle de glace', de: 'Eis-Zauberkreis', es: 'Círculo de hielo', it: 'Cerchio del ghiaccio' },
  '風魔法陣': { en: 'Wind circle', ja: '風の魔法陣', ko: '바람 마법진', fr: 'Cercle du vent', de: 'Wind-Zauberkreis', es: 'Círculo de viento', it: 'Cerchio del vento' },
  '雷魔法陣': { en: 'Thunder circle', ja: '雷の魔法陣', ko: '번개 마법진', fr: 'Cercle de la foudre', de: 'Donner-Zauberkreis', es: 'Círculo del trueno', it: 'Cerchio del tuono' },
  '影魔法陣': { en: 'Shadow circle', ja: '影の魔法陣', ko: '그림자 마법진', fr: 'Cercle de l’ombre', de: 'Schatten-Zauberkreis', es: 'Círculo de sombra', it: 'Cerchio dell’ombra' },
  '血魔法陣': { en: 'Blood circle', ja: '血の魔法陣', ko: '피 마법진', fr: 'Cercle du sang', de: 'Blut-Zauberkreis', es: 'Círculo de sangre', it: 'Cerchio del sangue' },
  '毒魔法陣': { en: 'Poison circle', ja: '毒の魔法陣', ko: '독 마법진', fr: 'Cercle du poison', de: 'Gift-Zauberkreis', es: 'Círculo de veneno', it: 'Cerchio del veleno' },
  '不死魔法陣': { en: 'Undead circle', ja: '不死の魔法陣', ko: '언데드 마법진', fr: 'Cercle des morts-vivants', de: 'Untoten-Zauberkreis', es: 'Círculo de los no muertos', it: 'Cerchio dei non morti' },
  '日魔法陣': { en: 'Sun circle', ja: '日の魔法陣', ko: '태양 마법진', fr: 'Cercle du soleil', de: 'Sonnen-Zauberkreis', es: 'Círculo del sol', it: 'Cerchio del sole' },
  '月魔法陣': { en: 'Moon circle', ja: '月の魔法陣', ko: '달 마법진', fr: 'Cercle de la lune', de: 'Mond-Zauberkreis', es: 'Círculo de la luna', it: 'Cerchio della luna' },
  '星魔法陣': { en: 'Star circle', ja: '星の魔法陣', ko: '별 마법진', fr: 'Cercle des étoiles', de: 'Stern-Zauberkreis', es: 'Círculo de las estrellas', it: 'Cerchio delle stelle' },
  '靈魂魔法陣': { en: 'Soul circle', ja: '魂の魔法陣', ko: '영혼 마법진', fr: 'Cercle de l’âme', de: 'Seelen-Zauberkreis', es: 'Círculo del alma', it: 'Cerchio dell’anima' },

  // Star tool — zodiac constellations
  '牡羊座': { en: 'Aries', ja: 'おひつじ座', ko: '양자리', fr: 'Bélier', de: 'Widder', es: 'Aries', it: 'Ariete' },
  '金牛座': { en: 'Taurus', ja: 'おうし座', ko: '황소자리', fr: 'Taureau', de: 'Stier', es: 'Tauro', it: 'Toro' },
  '雙子座': { en: 'Gemini', ja: 'ふたご座', ko: '쌍둥이자리', fr: 'Gémeaux', de: 'Zwillinge', es: 'Géminis', it: 'Gemelli' },
  '巨蟹座': { en: 'Cancer', ja: 'かに座', ko: '게자리', fr: 'Cancer', de: 'Krebs', es: 'Cáncer', it: 'Cancro' },
  '獅子座': { en: 'Leo', ja: 'しし座', ko: '사자자리', fr: 'Lion', de: 'Löwe', es: 'Leo', it: 'Leone' },
  '處女座': { en: 'Virgo', ja: 'おとめ座', ko: '처녀자리', fr: 'Vierge', de: 'Jungfrau', es: 'Virgo', it: 'Vergine' },
  '天秤座': { en: 'Libra', ja: 'てんびん座', ko: '천칭자리', fr: 'Balance', de: 'Waage', es: 'Libra', it: 'Bilancia' },
  '天蠍座': { en: 'Scorpio', ja: 'さそり座', ko: '전갈자리', fr: 'Scorpion', de: 'Skorpion', es: 'Escorpio', it: 'Scorpione' },
  '射手座': { en: 'Sagittarius', ja: 'いて座', ko: '궁수자리', fr: 'Sagittaire', de: 'Schütze', es: 'Sagitario', it: 'Sagittario' },
  '魔羯座': { en: 'Capricorn', ja: 'やぎ座', ko: '염소자리', fr: 'Capricorne', de: 'Steinbock', es: 'Capricornio', it: 'Capricorno' },
  '水瓶座': { en: 'Aquarius', ja: 'みずがめ座', ko: '물병자리', fr: 'Verseau', de: 'Wassermann', es: 'Acuario', it: 'Acquario' },
  '雙魚座': { en: 'Pisces', ja: 'うお座', ko: '물고기자리', fr: 'Poissons', de: 'Fische', es: 'Piscis', it: 'Pesci' },

  // Star tool — POI category groups
  '人文觀光': { en: 'Culture & sights', ja: '文化・観光', ko: '문화·관광', fr: 'Culture et tourisme', de: 'Kultur & Sehenswürdigkeiten', es: 'Cultura y turismo', it: 'Cultura e turismo' },
  '公共機構': { en: 'Public services', ja: '公共機関', ko: '공공기관', fr: 'Services publics', de: 'Öffentliche Einrichtungen', es: 'Servicios públicos', it: 'Servizi pubblici' },
  '商業': { en: 'Commercial', ja: '商業', ko: '상업', fr: 'Commerce', de: 'Gewerbe', es: 'Comercial', it: 'Commerciale' },
  '餐飲': { en: 'Food & drink', ja: '飲食', ko: '식음료', fr: 'Restauration', de: 'Gastronomie', es: 'Restauración', it: 'Ristorazione' },
  '自然': { en: 'Nature', ja: '自然', ko: '자연', fr: 'Nature', de: 'Natur', es: 'Naturaleza', it: 'Natura' },

  // Star tool — POI categories
  '宗教': { en: 'Religion', ja: '宗教', ko: '종교', fr: 'Religion', de: 'Religion', es: 'Religión', it: 'Religione' },
  '景點展館': { en: 'Attractions', ja: '観光・展示', ko: '명소·전시', fr: 'Sites et musées', de: 'Attraktionen', es: 'Atracciones', it: 'Attrazioni' },
  '古蹟': { en: 'Historic sites', ja: '史跡', ko: '유적', fr: 'Sites historiques', de: 'Historische Stätten', es: 'Sitios históricos', it: 'Siti storici' },
  '公園': { en: 'Parks', ja: '公園', ko: '공원', fr: 'Parcs', de: 'Parks', es: 'Parques', it: 'Parchi' },
  '山峰': { en: 'Peaks', ja: '山頂', ko: '봉우리', fr: 'Sommets', de: 'Gipfel', es: 'Cumbres', it: 'Cime' },
  '水體': { en: 'Water bodies', ja: '水域', ko: '수역', fr: 'Plans d’eau', de: 'Gewässer', es: 'Masas de agua', it: 'Specchi d’acqua' },
  '水道': { en: 'Waterways', ja: '水路', ko: '수로', fr: 'Cours d’eau', de: 'Wasserläufe', es: 'Cursos de agua', it: 'Corsi d’acqua' },
  '公共建築': { en: 'Public buildings', ja: '公共建築', ko: '공공건물', fr: 'Bâtiments publics', de: 'Öffentliche Gebäude', es: 'Edificios públicos', it: 'Edifici pubblici' },
  '大眾運輸': { en: 'Public transport', ja: '公共交通', ko: '대중교통', fr: 'Transports publics', de: 'Nahverkehr', es: 'Transporte público', it: 'Trasporto pubblico' },
  '醫療': { en: 'Healthcare', ja: '医療', ko: '의료', fr: 'Santé', de: 'Gesundheit', es: 'Sanidad', it: 'Sanità' },
  '學校': { en: 'Schools', ja: '学校', ko: '학교', fr: 'Écoles', de: 'Schulen', es: 'Escuelas', it: 'Scuole' },
  '餐廳': { en: 'Restaurants', ja: 'レストラン', ko: '음식점', fr: 'Restaurants', de: 'Restaurants', es: 'Restaurantes', it: 'Ristoranti' },
  '速食連鎖': { en: 'Fast food chains', ja: 'ファストフード', ko: '패스트푸드', fr: 'Fast-foods', de: 'Fast-Food-Ketten', es: 'Comida rápida', it: 'Fast food' },
  '咖啡茶飲': { en: 'Cafés & tea', ja: 'カフェ・茶', ko: '카페·차', fr: 'Cafés et thés', de: 'Cafés & Tee', es: 'Cafés y té', it: 'Caffè e tè' },
  '夜生活': { en: 'Nightlife', ja: 'ナイトライフ', ko: '나이트라이프', fr: 'Vie nocturne', de: 'Nachtleben', es: 'Vida nocturna', it: 'Vita notturna' },
  '便利店': { en: 'Convenience stores', ja: 'コンビニ', ko: '편의점', fr: 'Supérettes', de: 'Kioske', es: 'Tiendas de conveniencia', it: 'Minimarket' },
  '賣場': { en: 'Stores & malls', ja: '量販・百貨', ko: '대형매장', fr: 'Grandes surfaces', de: 'Kaufhäuser', es: 'Grandes superficies', it: 'Centri commerciali' },
  '商辦': { en: 'Office towers', ja: 'オフィスビル', ko: '오피스빌딩', fr: 'Tours de bureaux', de: 'Bürotürme', es: 'Torres de oficinas', it: 'Torri per uffici' },
  '旅館複合': { en: 'Hotels & mixed use', ja: 'ホテル・複合', ko: '호텔·복합', fr: 'Hôtels et usage mixte', de: 'Hotels & Mischnutzung', es: 'Hoteles y uso mixto', it: 'Hotel e uso misto' },
};

const WMO_DESC = {
  0: { 'zh-TW': '晴天', en: 'Clear sky', ja: '快晴', ko: '맑음', fr: 'Ciel dégagé', de: 'Klarer Himmel', es: 'Cielo despejado', it: 'Cielo sereno' },
  1: { 'zh-TW': '大致晴朗', en: 'Mostly clear', ja: 'おおむね晴れ', ko: '대체로 맑음', fr: 'Plutôt dégagé', de: 'Überwiegend klar', es: 'Mayormente despejado', it: 'Prevalentemente sereno' },
  2: { 'zh-TW': '多雲', en: 'Partly cloudy', ja: '一部曇り', ko: '부분적으로 흐림', fr: 'Partiellement nuageux', de: 'Teilweise bewölkt', es: 'Parcialmente nuboso', it: 'Parzialmente nuvoloso' },
  3: { 'zh-TW': '陰天', en: 'Overcast', ja: '曇り', ko: '흐림', fr: 'Couvert', de: 'Bedeckt', es: 'Cubierto', it: 'Coperto' },
  45: { 'zh-TW': '霧', en: 'Fog', ja: '霧', ko: '안개', fr: 'Brouillard', de: 'Nebel', es: 'Niebla', it: 'Nebbia' },
  48: { 'zh-TW': '霜霧', en: 'Rime fog', ja: '着氷性霧', ko: '상고대 안개', fr: 'Brouillard givrant', de: 'Raureifnebel', es: 'Niebla con escarcha', it: 'Nebbia con brina' },
  51: { 'zh-TW': '小毛雨', en: 'Light drizzle', ja: '弱い霧雨', ko: '약한 이슬비', fr: 'Bruine faible', de: 'Leichter Nieselregen', es: 'Llovizna débil', it: 'Pioviggine debole' },
  53: { 'zh-TW': '毛雨', en: 'Drizzle', ja: '霧雨', ko: '이슬비', fr: 'Bruine', de: 'Nieselregen', es: 'Llovizna', it: 'Pioviggine' },
  55: { 'zh-TW': '大毛雨', en: 'Heavy drizzle', ja: '強い霧雨', ko: '강한 이슬비', fr: 'Bruine forte', de: 'Starker Nieselregen', es: 'Llovizna intensa', it: 'Pioviggine forte' },
  61: { 'zh-TW': '小雨', en: 'Light rain', ja: '小雨', ko: '약한 비', fr: 'Pluie faible', de: 'Leichter Regen', es: 'Lluvia débil', it: 'Pioggia debole' },
  63: { 'zh-TW': '中雨', en: 'Moderate rain', ja: '雨', ko: '보통 비', fr: 'Pluie modérée', de: 'Mäßiger Regen', es: 'Lluvia moderada', it: 'Pioggia moderata' },
  65: { 'zh-TW': '大雨', en: 'Heavy rain', ja: '強い雨', ko: '강한 비', fr: 'Forte pluie', de: 'Starker Regen', es: 'Lluvia intensa', it: 'Pioggia forte' },
  71: { 'zh-TW': '小雪', en: 'Light snow', ja: '小雪', ko: '약한 눈', fr: 'Neige faible', de: 'Leichter Schnee', es: 'Nieve débil', it: 'Neve debole' },
  73: { 'zh-TW': '中雪', en: 'Moderate snow', ja: '雪', ko: '보통 눈', fr: 'Neige modérée', de: 'Mäßiger Schnee', es: 'Nieve moderada', it: 'Neve moderata' },
  75: { 'zh-TW': '大雪', en: 'Heavy snow', ja: '大雪', ko: '폭설', fr: 'Forte neige', de: 'Starker Schnee', es: 'Nieve intensa', it: 'Neve forte' },
  80: { 'zh-TW': '陣雨', en: 'Rain showers', ja: 'にわか雨', ko: '소나기', fr: 'Averses', de: 'Regenschauer', es: 'Chubascos', it: 'Rovesci' },
  81: { 'zh-TW': '中陣雨', en: 'Moderate showers', ja: 'やや強いにわか雨', ko: '보통 소나기', fr: 'Averses modérées', de: 'Mäßige Schauer', es: 'Chubascos moderados', it: 'Rovesci moderati' },
  82: { 'zh-TW': '大陣雨', en: 'Heavy showers', ja: '強いにわか雨', ko: '강한 소나기', fr: 'Fortes averses', de: 'Starke Schauer', es: 'Chubascos intensos', it: 'Rovesci forti' },
  95: { 'zh-TW': '雷暴', en: 'Thunderstorm', ja: '雷雨', ko: '뇌우', fr: 'Orage', de: 'Gewitter', es: 'Tormenta', it: 'Temporale' },
  96: { 'zh-TW': '雷暴伴冰雹', en: 'Thunderstorm with hail', ja: 'ひょうを伴う雷雨', ko: '우박 동반 뇌우', fr: 'Orage avec grêle', de: 'Gewitter mit Hagel', es: 'Tormenta con granizo', it: 'Temporale con grandine' },
  99: { 'zh-TW': '強雷暴伴冰雹', en: 'Severe thunderstorm with hail', ja: '激しいひょう雷雨', ko: '강한 우박 동반 뇌우', fr: 'Orage violent avec grêle', de: 'Schweres Gewitter mit Hagel', es: 'Tormenta fuerte con granizo', it: 'Temporale forte con grandine' },
  unknown: { 'zh-TW': '未知', en: 'Unknown', ja: '不明', ko: '알 수 없음', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido', it: 'Sconosciuto' },
  unavailable: { 'zh-TW': '無法取得', en: 'Unavailable', ja: '取得不可', ko: '가져올 수 없음', fr: 'Indisponible', de: 'Nicht verfügbar', es: 'No disponible', it: 'Non disponibile' },
};

let currentLanguage = detectLanguage();
const textOriginals = new WeakMap();
let observer = null;
let onLanguageChange = null;
let translationLanguageOverride = null;
const pendingTranslationRoots = new Set();
let pendingTranslationFrame = 0;

function scheduleTranslateTree(root) {
  if (!root) return;
  pendingTranslationRoots.add(root);
  if (pendingTranslationFrame) return;
  const schedule = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame
    : (cb) => setTimeout(cb, 0);
  pendingTranslationFrame = schedule(() => {
    pendingTranslationFrame = 0;
    const roots = Array.from(pendingTranslationRoots);
    pendingTranslationRoots.clear();
    roots.forEach(translateTree);
  });
}

export function detectLanguage() {
  const saved = localStorage.getItem(LS_LANGUAGE_KEY);
  if (saved && SUPPORTED.has(saved)) return saved;
  const navLangs = navigator.languages?.length ? navigator.languages : [navigator.language || 'zh-TW'];
  for (const raw of navLangs) {
    const lang = String(raw || '').toLowerCase();
    if (lang.startsWith('zh')) return 'zh-TW';
    const base = lang.split('-')[0];
    if (SUPPORTED.has(base)) return base;
  }
  return 'zh-TW';
}

export function getLanguage() {
  return currentLanguage;
}

export function setLanguage(lang) {
  currentLanguage = SUPPORTED.has(lang) ? lang : 'zh-TW';
  localStorage.setItem(LS_LANGUAGE_KEY, currentLanguage);
  applyTranslations();
  onLanguageChange?.(currentLanguage);
}

export function t(key, params = {}) {
  const entry = STRINGS[key] || PHRASES[key];
  const fallback = entry?.['zh-TW'] ?? key;
  let value = entry?.[currentLanguage] ?? fallback;
  if (value == null) value = fallback;
  return interpolate(value, params);
}

export function tWmo(code, kind = 'desc') {
  if (kind !== 'desc') return '';
  const entry = WMO_DESC[code] || WMO_DESC.unknown;
  return entry[currentLanguage] || entry['zh-TW'];
}

export function translateWeatherText(value) {
  if (value == null) return value;
  const raw = String(value);
  const match = raw.match(/^(\S+)(?:\s+(.+))?$/);
  if (!match) return raw;
  const icon = match[1] || '';
  const desc = (match[2] || '').trim();
  if (!desc || desc === '—') return translateWmoDescription(raw) || raw;
  const translated = translateWmoDescription(desc);
  return translated ? `${icon} ${translated}`.trim() : raw;
}

function translateWmoDescription(desc) {
  const normalized = String(desc || '').trim();
  if (!normalized) return '';
  for (const entry of Object.values(WMO_DESC)) {
    if (Object.values(entry).includes(normalized)) {
      return entry[currentLanguage] || entry['zh-TW'] || normalized;
    }
  }
  return translatePhrase(normalized);
}

export function translatePhrase(text) {
  return translatePhraseForLanguage(text, currentLanguage);
}

function translatePhraseForLanguage(text, language) {
  if (text == null) return text;
  const raw = String(text);
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return raw;
  const direct = PHRASES[trimmed] || STRINGS[trimmed];
  if (direct) return preserveOuterWhitespace(raw, direct[language] ?? direct['zh-TW'] ?? trimmed);

  const previousOverride = translationLanguageOverride;
  translationLanguageOverride = language;
  try {
    const pattern = translatePattern(trimmed);
    return pattern ? preserveOuterWhitespace(raw, pattern) : raw;
  } finally {
    translationLanguageOverride = previousOverride;
  }
}

export function applyTranslations(root = document) {
  document.documentElement.lang = currentLanguage;
  document.title = t('Mapping Elf — GPX 軌跡生成器');
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = t('app.description');
  translateTree(root);
  updateLanguageSelect();
  updateQuoteVisibility();
  renderInstructionsContent();
}

export function initI18n(options = {}) {
  onLanguageChange = options.onLanguageChange || null;
  installLanguageSelect();
  applyTranslations();
  if (!observer && document.body) {
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        mutation.addedNodes.forEach(node => {
          if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) scheduleTranslateTree(node);
        });
        if (mutation.type === 'characterData') scheduleTranslateTree(mutation.target);
        if (mutation.type === 'attributes') translateElementAttributes(mutation.target);
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['title', 'placeholder', 'aria-label', 'alt'],
    });
  }
}

function installLanguageSelect() {
  if (document.getElementById('language-select')) return;
  const host = document.querySelector('.side-panel-header-actions') || document.querySelector('.toolbar-right');
  if (!host) return;
  const label = document.createElement('label');
  label.className = 'language-switcher';
  label.title = t('語言');
  label.innerHTML = `<span class="language-switcher-icon" aria-hidden="true">文</span><select id="language-select" aria-label="${t('語言')}"></select>`;
  const select = label.querySelector('select');
  LANGUAGES.forEach(({ code, label }) => {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = label;
    select.appendChild(opt);
  });
  select.value = currentLanguage;
  select.addEventListener('change', () => setLanguage(select.value));
  const instructionsBtn = host.querySelector('#btn-open-instructions');
  if (instructionsBtn) {
    host.insertBefore(label, instructionsBtn);
  } else {
    host.prepend(label);
  }
}

function updateLanguageSelect() {
  const select = document.getElementById('language-select');
  if (select) select.value = currentLanguage;
  const label = document.querySelector('.language-switcher');
  if (label) label.title = t('語言');
  if (select) select.setAttribute('aria-label', t('語言'));
}

function updateQuoteVisibility() {
  const quote = document.querySelector('.quote-zh');
  if (!quote) return;
  quote.hidden = currentLanguage === 'en';
}

function renderInstructionsContent() {
  const content = document.querySelector('.instructions-content');
  if (!content) return;
  const html = [
    instructionRow([
      instructionGroup('📱', '手機版天氣卡', [
        badgeLine('上滑', '切換 詳細/簡要 模式'),
        badgeLine('下滑', '關閉天氣卡'),
        badgeLine('左右輕掃', '切換點位'),
        plainLine('標籤與卡片均支援集體連動'),
      ]),
      instructionGroup('💻', '電腦版快捷鍵', [
        `<li><span class="instr-badge">↑</span> / <span class="instr-badge">↓</span>: ${instructionText('展開/縮放或關閉卡片')}</li>`,
        `<li><span class="instr-badge">←</span> / <span class="instr-badge">→</span>: ${instructionText('左右切換點位')}</li>`,
        `<li><span class="instr-badge">Ctrl+Z</span>: ${instructionText('復原')} / <span class="instr-badge">Ctrl+Shift+Z</span>: ${instructionText('重做')}</li>`,
        `<li><span class="instr-badge">Esc</span>: ${instructionText('關閉搜尋結果或選單')}</li>`,
      ], 'instr-group-desktop-only'),
    ]),
    instructionRow([
      instructionGroup('📍', 'GPS 游標與定位', [
        `<li>${instructionText('點擊右側')} ${instructionKey('定位按鈕')} ${instructionText('放置游標')}</li>`,
        `<li>${instructionText('點擊/長按游標可')} ${instructionKey('設為航點')} ${instructionText('或查詢天氣')}</li>`,
      ]),
      instructionGroup('⭐', '我的最愛與匯出', [
        `<li>${instructionText('點擊')} ${instructionKey('星號')} ${instructionText('儲存路線，上限 10 筆')}</li>`,
        plainLine('支援匯出 GPX、KML 與離線地圖包'),
      ]),
    ]),
    instructionRow([
      instructionGroup('🧭', '路線規劃說明', [
        plainLine('依序點選地圖即可建立航點；拖曳航點可微調路線位置'),
        `<li><span class="instr-badge">${t('單程')}</span> ${instructionText('適合 A 到 B；')} <span class="instr-badge">${t('來回')}</span> ${instructionText('會自動折返；')} <span class="instr-badge">${t('O繞')}</span> ${instructionText('會尋找回到起點的替代路線')}</li>`,
        plainLine('若出現多條候選路線，可點選候選卡或地圖上的軌跡切換主路線'),
        plainLine('用繪圖板畫出形狀，即可在當前位置附近規劃最接近該形狀的 O繞跑步路線'),
      ]),
      instructionGroup('🌦', '天氣資料說明', [
        plainLine('短期預報優先參考 Open-Meteo；需要比對模式時可切換 Windy 模型'),
        plainLine('天氣卡顯示的是航點附近資料，山區微地形與稜線風仍需現地判斷'),
        plainLine('出發前建議重整資料，並留意降雨、體感溫度、陣風與雷雨指標'),
      ]),
    ]),
    instructionRow([
      instructionGroup('🧮', '估時小提醒', [
        plainLine('配速估算會受到坡度、距離、負重、休息與疲勞設定影響'),
        plainLine('匯入自己的 GPX/KML 並填入實際耗時，可建立更貼近個人體感的校正倍率'),
        plainLine('估時適合做行程規劃基準；困難地形、摸黑、濕滑路況請預留額外時間'),
      ]),
      instructionGroup('🗺', '離線地圖包提醒', [
        plainLine('.melmap 可保存路線、航點、目前圖層圖磚與部分個人偏好'),
        plainLine('離線圖磚只會包含匯出當下選取的範圍與縮放層級'),
        plainLine('地圖包可能較大；出發前請先匯入測試，確認路線與圖層都能正常開啟'),
      ]),
    ]),
    `<div class="instr-group" style="margin-bottom: 16px;">
      ${instructionTitle('💡', '使用者小提示')}
      <ul class="instr-list" style="margin: 0; padding-left: 18px; line-height: 1.6;">
        ${tipLine('快速複製', '點擊任何座標、GPS 游標或天氣卡中的經緯度，即可複製到剪貼簿')}
        ${tipLine('收起也能找點', '側欄收起時，點頂部標題仍可搜尋地點、切換運動或天氣模式')}
        ${tipLine('同步查看高度', '拖曳高度圖游標可同步高亮地圖位置；雙擊高度圖可快速收放面板')}
        <li>${instructionLabel('快速編輯航點')}: ${instructionText('雙擊側欄或表頭的')} ${instructionKey('名稱')} ${instructionText('可改名；長按或右鍵地圖航點可拖曳微調')}</li>
        ${tipLine('重疊層級切換', '重疊軌跡可雙擊軌跡輪換上下層；重疊航點可雙擊航點切換顯示層級，已選取時再點一次也會輪換；長按或右鍵航點只會拖曳微調')}
        ${tipLine('天氣卡操作', '大格可點天氣圖示或下滑關閉、點空白處縮小，且只操作目前卡片；小格可點資訊展開、點圖示關閉，會依集體設定連動；再次開啟會記住大格或小格')}
        ${tipLine('批次天氣卡', '在「副航點設置」勾選連動對象後，收合、展開或關閉會套用到整組天氣卡')}
        ${tipLine('拖曳刪除與取消', '地圖航點、側欄與表格項目拖曳時會出現取消與移除區；拖到移除區刪除，拖到取消區取消本次拖曳；最愛項目拖出框外刪除，放回框內取消')}
      </ul>
    </div>`,
  ].join('');
  if (content.dataset.renderedLang === currentLanguage && content.innerHTML === html) return;
  content.dataset.renderedLang = currentLanguage;
  content.innerHTML = html;
}

function instructionRow(groups) {
  return `<div class="instr-row" style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px;">${groups.join('')}</div>`;
}

function instructionGroup(icon, title, lines, extraClass = '') {
  return `<div class="instr-group${extraClass ? ` ${extraClass}` : ''}">${instructionTitle(icon, title)}<ul class="instr-list" style="margin: 0; padding-left: 18px; line-height: 1.6;">${lines.join('')}</ul></div>`;
}

function instructionTitle(icon, title) {
  return `<div class="instr-title" style="font-weight: bold; color: var(--text-primary); margin-bottom: 8px; display: flex; align-items: center; gap: 6px;">${icon} ${t(title)}</div>`;
}

function badgeLine(badge, text) {
  return `<li><span class="instr-badge">${t(badge)}</span>: ${instructionText(text)}</li>`;
}

function plainLine(text) {
  return `<li>${instructionText(text)}</li>`;
}

function tipLine(label, text) {
  return `<li>${instructionLabel(label)}: ${instructionText(text)}</li>`;
}

function instructionText(key) {
  return highlightInstructionText(t(key));
}

function instructionLabel(key) {
  return `<span class="instr-label">${escapeHtml(t(key))}</span>`;
}

function instructionKey(key) {
  return `<span class="instr-key">${escapeHtml(t(key))}</span>`;
}

const INSTRUCTION_HIGHLIGHT_KEYS = [
  '切換 詳細/簡要 模式',
  '關閉天氣卡',
  '切換點位',
  '集體連動',
  '展開',
  '關閉',
  '搜尋',
  '選單',
  '定位按鈕',
  '游標',
  '設為航點',
  '或查詢天氣',
  '星號',
  '匯入',
  '匯出',
  '路線',
  '航點',
  '軌跡',
  '天氣卡',
  '拖曳',
  '雙擊',
  '長按',
  '右鍵',
  '收合',
  '縮小',
  '候選路線',
  '候選卡',
  '主路線',
  '天氣',
  '降雨',
  '陣風',
  '雷暴',
  '配速',
  '距離',
  '負重',
  '休息間隔',
  '疲勞程度',
  '個人配速校正',
  '座標',
  '剪貼簿',
  '移除',
  '取消',
  '移除區',
  '取消區',
  '集體連動',
];

const INSTRUCTION_SHARED_HIGHLIGHTS = [
  'GPS',
  'GPX',
  'KML',
  'Open-Meteo',
  'Windy',
  '.melmap',
  'Ctrl+Z',
  'Ctrl+Shift+Z',
  'Esc',
  '16 天',
  '1940 年',
  '10 筆',
  '10 entries',
];

function highlightInstructionText(value) {
  const text = String(value ?? '');
  if (!text) return '';
  const terms = getInstructionHighlightTerms();
  if (!terms.length) return escapeHtml(text);
  const haystack = text.toLocaleLowerCase();
  const ranges = [];
  for (const term of terms) {
    const needle = term.toLocaleLowerCase();
    let index = haystack.indexOf(needle);
    while (index !== -1) {
      const end = index + term.length;
      if (!ranges.some(([start, stop]) => index < stop && end > start)) {
        ranges.push([index, end]);
      }
      index = haystack.indexOf(needle, index + Math.max(needle.length, 1));
    }
  }
  if (!ranges.length) return escapeHtml(text);
  ranges.sort((a, b) => a[0] - b[0]);
  let html = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    html += escapeHtml(text.slice(cursor, start));
    html += `<span class="instr-key">${escapeHtml(text.slice(start, end))}</span>`;
    cursor = end;
  }
  html += escapeHtml(text.slice(cursor));
  return html;
}

function getInstructionHighlightTerms() {
  const localized = INSTRUCTION_HIGHLIGHT_KEYS
    .map(key => t(key))
    .concat(INSTRUCTION_SHARED_HIGHLIGHTS);
  return [...new Set(localized)]
    .map(term => String(term || '').trim())
    .filter(term => term.length >= 2)
    .sort((a, b) => b.length - a.length);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function translateTree(root) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root !== document) return;
  const element = root.nodeType === Node.ELEMENT_NODE ? root : document.body;
  if (!element) return;
  translateElementAttributes(element);
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (['SCRIPT', 'STYLE', 'TEXTAREA'].includes(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[data-i18n-skip]')) return NodeFilter.FILTER_REJECT;
      return /[\u4e00-\u9fff]/.test(node.nodeValue || '') || textOriginals.has(node)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP;
    },
  });
  let node;
  while ((node = walker.nextNode())) translateTextNode(node);
  element.querySelectorAll?.('[title], [placeholder], [aria-label], [alt]').forEach(translateElementAttributes);
}

function translateTextNode(node) {
  if (!textOriginals.has(node)) {
    textOriginals.set(node, node.nodeValue);
  } else {
    const previousOriginal = textOriginals.get(node);
    const currentValue = node.nodeValue || '';
    if (!isKnownTranslation(currentValue, previousOriginal) && /[\u4e00-\u9fff]/.test(currentValue)) {
      textOriginals.set(node, currentValue);
    }
  }
  const original = textOriginals.get(node);
  const translated = translatePhrase(original);
  if (node.nodeValue !== translated) node.nodeValue = translated;
}

function translateElementAttributes(el) {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) return;
  if (el.dataset.i18n) {
    const translated = t(el.dataset.i18n);
    if (el.textContent !== translated) el.textContent = translated;
  }
  if (el.dataset.i18nTitle) {
    const tr = t(el.dataset.i18nTitle);
    if (el.getAttribute('title') !== tr) el.setAttribute('title', tr);
  }
  if (el.dataset.i18nPlaceholder) {
    const tr = t(el.dataset.i18nPlaceholder);
    if (el.getAttribute('placeholder') !== tr) el.setAttribute('placeholder', tr);
  }
  if (el.dataset.i18nAriaLabel) {
    const tr = t(el.dataset.i18nAriaLabel);
    if (el.getAttribute('aria-label') !== tr) el.setAttribute('aria-label', tr);
  }
  if (el.dataset.i18nAlt) {
    const tr = t(el.dataset.i18nAlt);
    if (el.getAttribute('alt') !== tr) el.setAttribute('alt', tr);
  }
  ['title', 'placeholder', 'aria-label', 'alt'].forEach(attr => {
    if (!el.hasAttribute(attr)) return;
    const key = `i18nOriginal${attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}`;
    const currentValue = el.getAttribute(attr) || '';
    if (!el.dataset[key]) {
      el.dataset[key] = currentValue;
    } else {
      if (!isKnownTranslation(currentValue, el.dataset[key]) && /[\u4e00-\u9fff]/.test(currentValue)) {
        el.dataset[key] = currentValue;
      }
    }
    const translated = translatePhrase(el.dataset[key]);
    if (el.getAttribute(attr) !== translated) el.setAttribute(attr, translated);
  });
}

function isKnownTranslation(value, original) {
  const rendered = String(value ?? '');
  return LANGUAGES.some(({ code }) => translatePhraseForLanguage(original, code) === rendered);
}

function translatePattern(text) {
  let m = text.match(/^航點 (\d+)$/);
  if (m) return withNum('Waypoint {n}', 'ウェイポイント {n}', '웨이포인트 {n}', 'Waypoint {n}', 'Wegpunkt {n}', 'Waypoint {n}', 'Waypoint {n}', m[1]);
  m = text.match(/^副航點(?:\s+(\d+))?$/);
  if (m) return withNum(m[1] ? 'Secondary waypoint {n}' : 'Secondary waypoint', m[1] ? '副ウェイポイント {n}' : '副ウェイポイント', m[1] ? '보조 웨이포인트 {n}' : '보조 웨이포인트', m[1] ? 'Waypoint secondaire {n}' : 'Waypoint secondaire', m[1] ? 'Neben-Wegpunkt {n}' : 'Neben-Wegpunkt', m[1] ? 'Waypoint secundario {n}' : 'Waypoint secundario', m[1] ? 'Waypoint secondario {n}' : 'Waypoint secondario', m[1]);
  // Legacy label kept for stored waypoints/.melmap saved before the 中繼點→副航點 rename.
  m = text.match(/^中繼點(?:\s+(\d+))?$/);
  if (m) return withNum(m[1] ? 'Intermediate point {n}' : 'Intermediate point', m[1] ? '中間点 {n}' : '中間点', m[1] ? '중간 지점 {n}' : '중간 지점', m[1] ? 'Point intermédiaire {n}' : 'Point intermédiaire', m[1] ? 'Zwischenpunkt {n}' : 'Zwischenpunkt', m[1] ? 'Punto intermedio {n}' : 'Punto intermedio', m[1] ? 'Punto intermedio {n}' : 'Punto intermedio', m[1]);
  m = text.match(/^(\d+) 條方案$/);
  if (m) return withNum('{n} options', '{n}案', '{n}개 경로', '{n} options', '{n} Optionen', '{n} opciones', '{n} opzioni', m[1]);
  m = text.match(/^(\d+) 個航點$/);
  if (m) return withNum('{n} waypoints', '{n}ウェイポイント', '{n}개 웨이포인트', '{n} waypoints', '{n} Wegpunkte', '{n} waypoints', '{n} waypoint', m[1]);
  m = text.match(/^已找到 (\d+) 個魔法陣$/);
  if (m) return withNum('Found {n} magic circles', '魔法陣を{n}件見つけました', '마법진 {n}개를 찾았습니다', '{n} cercles magiques trouvés', '{n} Zauberkreise gefunden', '{n} círculos mágicos encontrados', 'Trovati {n} cerchi magici', m[1]);
  m = text.match(/^已帶入 (\d+) 個魔法陣頂點並開始規劃路線$/);
  if (m) return withNum('Imported {n} magic circle vertices — planning the route', '魔法陣の頂点{n}件を取り込み、ルートを計画します', '마법진 꼭짓점 {n}개를 가져와 경로를 계획합니다', '{n} sommets importés — planification de l’itinéraire', '{n} Eckpunkte übernommen – Route wird geplant', '{n} vértices importados: planificando la ruta', 'Importati {n} vertici: pianificazione del percorso', m[1]);
  m = text.match(/^圖磚 (\d+)\/(\d+)$/);
  if (m) return withNum('Tiles {n}', 'タイル {n}', '타일 {n}', 'Tuiles {n}', 'Kacheln {n}', 'Teselas {n}', 'Tile {n}', `${m[1]}/${m[2]}`);
  m = text.match(/^還原圖磚 (\d+)\/(\d+)$/);
  if (m) return withNum('Restoring tiles {n}', 'タイルを復元 {n}', '타일 복원 {n}', 'Restauration des tuiles {n}', 'Kacheln wiederherstellen {n}', 'Restaurando teselas {n}', 'Ripristino tile {n}', `${m[1]}/${m[2]}`);
  m = text.match(/^快取瓦片：(\d+) 個$/);
  if (m) return withNum('Cached tiles: {n}', 'キャッシュタイル：{n}', '캐시 타일: {n}개', 'Tuiles en cache : {n}', 'Gecachte Kacheln: {n}', 'Teselas en caché: {n}', 'Tile in cache: {n}', m[1]);
  m = text.match(/^已刪除 (\d+) 張圖磚$/);
  if (m) return withNum('Deleted {n} tiles', '{n}タイルを削除しました', '{n}개 타일 삭제됨', '{n} tuiles supprimées', '{n} Kacheln gelöscht', '{n} teselas eliminadas', '{n} tile eliminate', m[1]);
  m = text.match(/^已複製座標 (.+)$/);
  if (m) return phraseWithText('Copied coordinates {x}', '座標をコピーしました {x}', '좌표 복사됨 {x}', 'Coordonnées copiées {x}', 'Koordinaten kopiert {x}', 'Coordenadas copiadas {x}', 'Coordinate copiate {x}', m[1]);
  m = text.match(/^已載入 (\d+) 條校正軌跡$/);
  if (m) return withNum('Loaded {n} calibration tracks', '{n}本の補正軌跡を読み込みました', '{n}개 보정 트랙을 불러왔습니다', '{n} traces de calibration chargées', '{n} Kalibrier-Tracks geladen', '{n} tracks de calibración cargados', '{n} tracce di calibrazione caricate', m[1]);
  m = text.match(/^校正軌跡讀取失敗：(.+)$/);
  if (m) return phraseWithText('Failed to read calibration track: {x}', '補正軌跡の読み込みに失敗：{x}', '보정 트랙 읽기 실패: {x}', 'Échec de lecture de la trace : {x}', 'Kalibrier-Track konnte nicht gelesen werden: {x}', 'Error al leer track de calibración: {x}', 'Lettura traccia di calibrazione non riuscita: {x}', m[1]);
  m = text.match(/^已關閉 (\d+) 個天氣卡$/);
  if (m) return withNum('Closed {n} weather cards', '{n}枚の天気カードを閉じました', '{n}개 날씨 카드를 닫았습니다', '{n} cartes météo fermées', '{n} Wetterkarten geschlossen', '{n} tarjetas del tiempo cerradas', '{n} schede meteo chiuse', m[1]);
  m = text.match(/^已切換 (\d+) 個天氣卡模式$/);
  if (m) return withNum('Toggled {n} weather cards', '{n}枚の天気カードを切り替えました', '{n}개 날씨 카드 모드를 전환했습니다', '{n} cartes météo changées', '{n} Wetterkarten umgeschaltet', '{n} tarjetas del tiempo cambiadas', '{n} schede meteo cambiate', m[1]);
  m = text.match(/^個人校正已更新：(.+)$/);
  if (m) return phraseWithText('Personal calibration updated: {x}', '個人補正を更新しました：{x}', '개인 보정 업데이트됨: {x}', 'Calibration personnelle mise à jour : {x}', 'Persönliche Kalibrierung aktualisiert: {x}', 'Calibración personal actualizada: {x}', 'Calibrazione personale aggiornata: {x}', m[1]);
  m = text.match(/^已依據「(.+)」重置配速時間$/);
  if (m) return phraseWithText('Pace times reset from “{x}”', '「{x}」を基準にペース時刻をリセットしました', '“{x}” 기준으로 페이스 시간을 재설정했습니다', 'Horaires d’allure réinitialisés depuis « {x} »', 'Tempozeiten ab „{x}“ zurückgesetzt', 'Tiempos de ritmo restablecidos desde “{x}”', 'Tempi di passo reimpostati da “{x}”', m[1]);
  m = text.match(/^已載入「(.+)」$/);
  if (m) return phraseWithText('Loaded “{x}”', '「{x}」を読み込みました', '“{x}” 불러옴', '« {x} » chargé', '„{x}“ geladen', '“{x}” cargado', '“{x}” caricato', m[1]);
  m = text.match(/^(.+) 檔案已匯出$/);
  if (m) return phraseWithText('{x} file exported', '{x}ファイルを書き出しました', '{x} 파일 내보냄', 'Fichier {x} exporté', '{x}-Datei exportiert', 'Archivo {x} exportado', 'File {x} esportato', m[1]);
  m = text.match(/^已匯入 (\d+) 個航點(.*)$/);
  if (m) return withNum('Imported {n} waypoints', '{n}ウェイポイントをインポートしました', '{n}개 웨이포인트 가져옴', '{n} waypoints importés', '{n} Wegpunkte importiert', '{n} waypoints importados', '{n} waypoint importati', m[1]);
  m = text.match(/^已匯入軌跡（(\d+) 個點(?:，(\d+) 個航點)?）$/);
  if (m) return withNum('Imported track ({n} points)', '軌跡をインポートしました（{n}点）', '트랙 가져옴 ({n}개 지점)', 'Trace importée ({n} points)', 'Track importiert ({n} Punkte)', 'Track importado ({n} puntos)', 'Traccia importata ({n} punti)', m[1]);
  m = text.match(/^已依繪製形狀產生 (\d+) 個航點$/);
  if (m) return withNum('Generated {n} waypoints from the drawn shape', '描いた形から{n}個のウェイポイントを生成しました', '그린 모양에서 웨이포인트 {n}개를 생성했습니다', '{n} waypoints générés depuis la forme dessinée', '{n} Wegpunkte aus der gezeichneten Form erzeugt', '{n} waypoints generados desde la forma dibujada', '{n} waypoint generati dalla forma disegnata', m[1]);
  m = text.match(/^形狀相似度 (\d+)%$/);
  if (m) return withNum('Shape similarity {n}%', '形状類似度 {n}%', '모양 유사도 {n}%', 'Similarité de forme {n}%', 'Formähnlichkeit {n}%', 'Similitud de forma {n}%', 'Somiglianza della forma {n}%', m[1]);
  m = text.match(/^已自動選取畫面中最高相似度起點 \(相似度 (\d+)%\)$/);
  if (m) return withNum('Auto-selected start point with highest similarity ({n}%)', '画面内で最高類似度の起点を自動選択しました（類似度 {n}%）', '화면 내 최고 유사도 시작점 자동 선택됨 (유사도 {n}%)', 'Point de départ à plus forte similarité sélectionné automatiquement ({n} %)', 'Startpunkt mit höchster Ähnlichkeit automatisch ausgewählt ({n} %)', 'Punto de inicio con mayor similitud seleccionado automáticamente ({n} %)', 'Punto di partenza con la massima somiglianza selezionato automaticamente ({n} %)', m[1]);
  m = text.match(/^產生 (\S+) 網格\.\.\.$/);
  if (m) return phraseWithText('Generating the {x} mesh...', '{x}メッシュを生成中...', '{x} 메시 생성 중...', 'Génération du maillage {x}...', '{x}-Netz wird erzeugt...', 'Generando la malla {x}...', 'Generazione mesh {x}...', m[1]);
  // Progress-readout counters — "<label> 3/12", the shape every long-running
  // task's detail line uses. The labels are ordinary PHRASES entries, so
  // translate the label and re-attach the count rather than adding a regex (and
  // eight translations) per task. Returning null for zh-TW lets the raw string
  // through untouched, same as withNum does.
  m = text.match(/^(.+?) (\d+\/\d+)$/);
  if (m) {
    const lang = translationLanguageOverride || currentLanguage;
    const entry = PHRASES[m[1]] || STRINGS[m[1]];
    const label = lang === 'zh-TW' ? null : entry?.[lang];
    if (label) return `${label} ${m[2]}`;
  }
  return null;
}

function withNum(en, ja, ko, fr, de, es, it, n) {
  const entry = { 'zh-TW': null, en, ja, ko, fr, de, es, it };
  return (entry[translationLanguageOverride || currentLanguage] || '').replace('{n}', n ?? '');
}

function phraseWithText(en, ja, ko, fr, de, es, it, x) {
  const entry = { 'zh-TW': null, en, ja, ko, fr, de, es, it };
  return (entry[translationLanguageOverride || currentLanguage] || '').replace('{x}', x ?? '');
}

function preserveOuterWhitespace(original, translated) {
  const start = original.match(/^\s*/)?.[0] || '';
  const end = original.match(/\s*$/)?.[0] || '';
  return `${start}${translated}${end}`;
}

function interpolate(value, params) {
  return String(value).replace(/\{(\w+)\}/g, (_, key) => params[key] ?? '');
}
