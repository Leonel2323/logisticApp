// Référentiel du jeu de démonstration : raisons sociales fictives mais plausibles au Cameroun et
// dans l'hinterland (Tchad, RCA), quartiers et axes réels de Douala, compagnies maritimes qui
// desservent le port, camions courants sur le corridor. Aucun nom de client n'imite une société
// existante ; aucune valeur n'est numérotée (« Client 12 ») : chaque fiche se lit comme une vraie.

// [nom, catégorie, ville, région, pays, rue, domaine e-mail (null : messagerie personnelle)]
const CLIENTS = [
  // Importateurs / exportateurs
  ['Moungo Agro-Export SARL', 'imp_exp', 'Penja', 'Littoral', 'Cameroun', 'Route de Njombé', 'moungo-agroexport.cm'],
  ['Cacao Sanaga Export SA', 'imp_exp', 'Mbalmayo', 'Centre', 'Cameroun', 'Quartier Oyack', 'cacaosanaga.cm'],
  ['Ets Fokou Négoce & Fils', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Rue Bebey Eyidi, Akwa', 'fokounegoce.cm'],
  ["Bois Tropicaux de l'Est SARL", 'imp_exp', 'Bertoua', 'Est', 'Cameroun', 'Route de Batouri', 'boistropicaux-est.cm'],
  ['Huileries de Dibombari SA', 'imp_exp', 'Dibombari', 'Littoral', 'Cameroun', 'Zone agro-industrielle', 'huileries-dibombari.cm'],
  ['Kribi Hévéa Industries SA', 'imp_exp', 'Kribi', 'Sud', 'Cameroun', 'Route de Lolabé', 'kribi-hevea.cm'],
  ['Nkam Café Export SARL', 'imp_exp', 'Nkongsamba', 'Littoral', 'Cameroun', 'Quartier Baressoum', 'nkamcafe.cm'],
  ['Biopharma Wouri Distribution SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Rue Njo-Njo, Bonapriso', 'biopharma-wouri.cm'],
  ['Electro-Akwa Import SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Boulevard de la Liberté, Akwa', 'electro-akwa.cm'],
  ['Quincaillerie Générale de Ndokoti', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Carrefour Ndokoti', 'qgn-douala.cm'],
  ['Minoterie de Bonabéri SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Bonabéri, route de Limbé', 'minoterie-bonaberi.cm'],
  ['Fako Banana Growers Ltd', 'imp_exp', 'Tiko', 'Sud-Ouest', 'Cameroun', 'Mutengene Road', 'fakobanana.cm'],
  ['Ets Tagne Auto Pièces', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Rue Toyota, Deïdo', null],
  ['Matériaux du Littoral SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Zone industrielle de Bassa', 'materiaux-littoral.cm'],
  ['Textiles Nfon Import', 'imp_exp', 'Bamenda', 'Nord-Ouest', 'Cameroun', 'Commercial Avenue', null],
  ['Ets Djoumessi Distribution', 'imp_exp', 'Bafoussam', 'Ouest', 'Cameroun', 'Marché A, avenue Ngouache', 'djoumessi-distribution.cm'],
  ['Coton Bénoué Export SARL', 'imp_exp', 'Garoua', 'Nord', 'Cameroun', 'Quartier Roumdé Adjia', 'cotonbenoue.cm'],
  ['Ferrailles et Métaux de Bassa SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Zone industrielle de Bassa', 'fmb-douala.cm'],
  ['Atlantique Froid SARL', 'imp_exp', 'Douala', 'Littoral', 'Cameroun', 'Port de pêche, Youpwé', 'atlantique-froid.cm'],
  ['Hauts Plateaux Agro SARL', 'imp_exp', 'Dschang', 'Ouest', 'Cameroun', 'Route de Fongo-Tongo', 'hautsplateaux-agro.cm'],
  // Intermédiaires (transitaires, commissionnaires en douane)
  ['Wouri Transit & Logistique SARL', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Rue Joss, Bonanjo', 'wouri-transit.cm'],
  ['Bonabéri Transit Services', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Bonabéri, ancienne route', 'bonaberi-transit.cm'],
  ['Akwa Commissionnaire en Douane SARL', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Rue Gallieni, Akwa', 'acd-douane.cm'],
  ['Estuaire Shipping & Forwarding', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Avenue du Port, Bonanjo', 'estuaire-forwarding.cm'],
  ['Littoral Freight Services SARL', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Boulevard de la République', 'lfs-cameroun.cm'],
  ['Sanaga Logistique Transit', 'intermediaire', 'Edéa', 'Littoral', 'Cameroun', 'Route nationale 3', 'sanaga-logistique.cm'],
  ['Atlantic Bridge Transit SARL', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Rue Kitchener, Bonanjo', 'atlanticbridge.cm'],
  ['Express Transit Ndokoti', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Carrefour Ndokoti', null],
  ['Golfe Cargo Consult SARL', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Rue de la Joie, Deïdo', 'golfecargo.cm'],
  ['Mungo Forwarding & Customs', 'intermediaire', 'Kribi', 'Sud', 'Cameroun', 'Quartier Mokolo, face au port', 'mungo-forwarding.cm'],
  ['Deïdo Transit International', 'intermediaire', 'Douala', 'Littoral', 'Cameroun', 'Rue Prince Bell, Deïdo', 'deido-transit.cm'],
  // Hinterland (Tchad, République centrafricaine)
  ['Ets Mahamat Abakar & Frères', 'hinterland', "N'Djamena", 'Chari-Baguirmi', 'Tchad', 'Avenue Charles de Gaulle', null],
  ['Sahel Import-Export SARL', 'hinterland', "N'Djamena", 'Chari-Baguirmi', 'Tchad', 'Quartier Moursal', 'sahel-importexport.td'],
  ['Moundou Distribution Générale', 'hinterland', 'Moundou', 'Logone Occidental', 'Tchad', 'Route de Doba', 'mdg-moundou.td'],
  ['Chari Logistique SARL', 'hinterland', "N'Djamena", 'Chari-Baguirmi', 'Tchad', 'Zone industrielle de Farcha', 'charilogistique.td'],
  ['Oubangui Négoce SARL', 'hinterland', 'Bangui', 'Bangui', 'République centrafricaine', 'Avenue Boganda', 'oubangui-negoce.cf'],
  ['Bangui Matériaux & Équipements', 'hinterland', 'Bangui', 'Bangui', 'République centrafricaine', 'Quartier Lakouanga', null],
  ['Ets Zakaria Haroun Commerce', 'hinterland', 'Sarh', 'Moyen-Chari', 'Tchad', 'Grand marché', null],
  // Particuliers
  ['Ngo Bayiha Esther', 'particulier', 'Douala', 'Littoral', 'Cameroun', 'Logpom, rue des Écoles', null],
  ['Tchakounté Rodrigue', 'particulier', 'Yaoundé', 'Centre', 'Cameroun', 'Bastos, rue 1.839', null],
  ['Abena Marie-Claire', 'particulier', 'Yaoundé', 'Centre', 'Cameroun', 'Odza, carrefour Borne 10', null],
  ['Fongang Steve', 'particulier', 'Bafoussam', 'Ouest', 'Cameroun', 'Quartier Tamdja', null],
  ['Ewodo Patrick', 'particulier', 'Douala', 'Littoral', 'Cameroun', 'Makepe, rue Saint-Tropez', null],
  ['Njikam Aïssatou', 'particulier', 'Foumban', 'Ouest', 'Cameroun', 'Quartier Njinka', null],
  ['Kuété Hervé', 'particulier', 'Douala', 'Littoral', 'Cameroun', 'Kotto, cité SIC', null],
  ['Mballa Sylvie', 'particulier', 'Kribi', 'Sud', 'Cameroun', 'Quartier Afan Mabé', null],
];

// Marchandises habituelles des exportateurs et importateurs (libellés de EXPORT_GOODS / IMPORT_GOODS) :
// un exportateur de cacao n'importe pas de poisson congelé.
const CLIENT_GOODS = {
  'Moungo Agro-Export SARL': ['Bananes', 'Poivre de Penja'],
  'Cacao Sanaga Export SA': ['Cacao en fèves'],
  'Ets Fokou Négoce & Fils': ['Riz parfumé en sacs', 'Sucre en sacs'],
  "Bois Tropicaux de l'Est SARL": ['Bois débités (sapelli)', 'Bois débités (ayous)'],
  'Huileries de Dibombari SA': ['Huile de palme brute'],
  'Kribi Hévéa Industries SA': ['Caoutchouc naturel'],
  'Nkam Café Export SARL': ['Café robusta vert'],
  'Biopharma Wouri Distribution SARL': ['Produits pharmaceutiques'],
  'Electro-Akwa Import SARL': ['Matériel électronique'],
  'Quincaillerie Générale de Ndokoti': ['Carreaux et sanitaires', 'Ciment en sacs'],
  'Minoterie de Bonabéri SARL': ['Farine de blé'],
  'Fako Banana Growers Ltd': ['Bananes'],
  'Ets Tagne Auto Pièces': ['Pièces détachées automobiles', 'Fûts de lubrifiants'],
  'Matériaux du Littoral SARL': ['Ciment en sacs', 'Engin de travaux publics', 'Carreaux et sanitaires'],
  'Textiles Nfon Import': ['Friperie en balles'],
  'Ets Djoumessi Distribution': ['Riz parfumé en sacs', 'Sucre en sacs', 'Engrais NPK'],
  'Coton Bénoué Export SARL': ['Coton fibre'],
  'Ferrailles et Métaux de Bassa SARL': ['Ferraille (déchets métalliques)'],
  'Atlantique Froid SARL': ['Poisson congelé'],
  'Hauts Plateaux Agro SARL': ['Café robusta vert', 'Poivre de Penja'],
};

// Chauffeurs : [prénom, nom]. Prénoms et noms courants au Cameroun, sans doublon de nom complet.
const DRIVERS = [
  ['Jean-Claude', 'Mbarga'], ['Paul', 'Ngono'], ['Emmanuel', 'Fotso'], ['Joseph', 'Kamga'],
  ['Samuel', 'Nkomo'], ['Daniel', 'Ewane'], ['André', 'Essomba'], ['Christian', 'Tchoupo'],
  ['Hervé', 'Njoya'], ['Vincent', 'Talla'], ['Marcel', 'Wandji'], ['Blaise', 'Mbida'],
  ['Félix', 'Ndongo'], ['Thierry', 'Abega'], ['Serge', 'Moukoko'], ['Eric', 'Tabe'],
  ['Robert', 'Ekotto'], ['Bernard', 'Nganou'], ['Michel', 'Fouda'], ['Alain', 'Kenfack'],
  ['Pierre', 'Owona'], ['Abdoulaye', 'Bello'], ['Oumarou', 'Hamadou'], ['Issa', 'Yaya'],
  ['Moussa', 'Aliyou'], ['Patrice', 'Ateba'], ['Gaston', 'Manga'], ['Roger', 'Bisseck'],
  ['Martin', 'Ndjock'], ['Didier', 'Mvogo'], ['Fabrice', 'Eyebe'], ['Clément', 'Nyobè'],
  ['Brice', 'Tsafack'], ['Yannick', 'Djomo'],
];

// Camions : [marque, modèle, type]. Les ensembles tracteur + semi-remorque tirent les 40 pieds.
const TRUCK_MODELS = [
  ['Mercedes-Benz', 'Actros 2645', 'TRACTEUR_SEMI'],
  ['Mercedes-Benz', 'Actros 1844', 'TRACTEUR_SEMI'],
  ['Renault Trucks', 'Kerax 440', 'TRACTEUR_SEMI'],
  ['MAN', 'TGS 33.440', 'TRACTEUR_SEMI'],
  ['Volvo', 'FH 460', 'TRACTEUR_SEMI'],
  ['Sinotruk', 'HOWO A7 371', 'TRACTEUR_SEMI'],
  ['Iveco', 'Trakker 440', 'TRACTEUR_SEMI'],
  ['Mercedes-Benz', 'Axor 1833', 'PORTEUR'],
  ['Renault Trucks', 'Midlum 270', 'PORTEUR'],
  ['Isuzu', 'FVZ 34', 'PORTEUR'],
  ['MAN', 'TGM 18.290', 'PORTEUR'],
];

// Codes de région des immatriculations camerounaises.
const PLATE_REGIONS = ['LT', 'LT', 'LT', 'CE', 'OU', 'SW'];

// Compagnies maritimes : [nom, poids, préfixes propriétaires ISO 6346, format du n° de booking, préfixe des plombs].
const SHIPPING_LINES = [
  ['MAERSK', 24, ['MSKU', 'MRKU', 'MAEU'], 'maersk', 'ML-CM'],
  ['MSC', 22, ['MSCU', 'MEDU', 'TGHU'], 'msc', 'FX'],
  ['CMA CGM', 20, ['CMAU', 'CGMU', 'TCLU'], 'cma', 'C'],
  ['HAPAG-LLOYD', 8, ['HLXU', 'HLBU'], 'hapag', 'HLD'],
  ['COSCO', 8, ['CSNU', 'CBHU'], 'cosco', 'CS'],
  ['ONE', 7, ['ONEU', 'NYKU'], 'one', 'ONE'],
  ['EVERGREEN', 6, ['EGHU', 'EISU'], 'evergreen', 'EMC'],
  ['PIL', 5, ['PCIU'], 'pil', 'PIL'],
];

// Navires (noms fictifs) et services qui touchent Douala / Kribi.
const VESSELS = {
  MAERSK: ['MAERSK WOURI', 'MAERSK SANAGA', 'MAERSK NYONG'],
  MSC: ['MSC LIMBE', 'MSC CAMPO', 'MSC MANOKA'],
  'CMA CGM': ['CMA CGM SOUELLABA', 'CMA CGM BAKASSI', 'CMA CGM DIBAMBA'],
  'HAPAG-LLOYD': ['BONNY EXPRESS', 'GUINEA EXPRESS'],
  COSCO: ['COSCO MUNGO', 'COSCO LOBE'],
  ONE: ['ONE ESTUARY', 'ONE SAWA'],
  EVERGREEN: ['EVER CAMEROON', 'EVER WOURI'],
  PIL: ['KOTA BAKASSI', 'KOTA MOUANKO'],
};

// Marchandises par flux : [libellé, catégorie de conteneur, types de conteneur possibles].
const EXPORT_GOODS = [
  ['Cacao en fèves', 'standard', ['40FT', '20FT']],
  ['Café robusta vert', 'standard', ['20FT']],
  ['Bois débités (sapelli)', 'open_top', ['40FT']],
  ['Bois débités (ayous)', 'standard', ['40HC', '40FT']],
  ['Caoutchouc naturel', 'standard', ['40FT', '20FT']],
  ['Bananes', 'reefer', ['40HC']],
  ['Coton fibre', 'standard', ['40HC']],
  ['Huile de palme brute', 'conteneur_citerne', ['20FT']],
  ['Ferraille (déchets métalliques)', 'open_top', ['20FT', '40FT']],
  ['Poivre de Penja', 'standard', ['20FT']],
];
const IMPORT_GOODS = [
  ['Riz parfumé en sacs', 'standard', ['40FT', '20FT']],
  ['Ciment en sacs', 'standard', ['20FT']],
  ['Pièces détachées automobiles', 'standard', ['40HC', '20FT']],
  ['Matériel électronique', 'standard', ['40HC']],
  ['Produits pharmaceutiques', 'reefer', ['20FT', '40HC']],
  ['Poisson congelé', 'reefer', ['40HC']],
  ['Farine de blé', 'standard', ['40FT']],
  ['Sucre en sacs', 'standard', ['20FT', '40FT']],
  ['Engrais NPK', 'standard', ['20FT']],
  ['Carreaux et sanitaires', 'standard', ['20FT']],
  ['Groupe électrogène industriel', 'flat_rack', ['40FT']],
  ['Engin de travaux publics', 'flat_rack', ['40FT']],
  ['Fûts de lubrifiants', 'standard', ['20FT']],
  ['Friperie en balles', 'standard', ['40HC']],
];
const PERSONAL_GOODS = [
  ['Effets personnels (déménagement)', 'standard', ['20FT']],
  ["Véhicule d'occasion", 'standard', ['20FT', '40FT']],
];

// Destinations hors Douala : [nom, km aller-retour, durée aller-retour en heures].
const ROUTES = {
  douala: [55, 4],
  edea: [140, 6],
  kribi: [340, 10],
  yaounde: [480, 13],
  mbalmayo: [560, 15],
  nkongsamba: [300, 9],
  penja: [130, 6],
  dibombari: [70, 4],
  tiko: [110, 5],
  bafoussam: [560, 15],
  dschang: [480, 14],
  foumban: [700, 18],
  bamenda: [700, 20],
  bertoua: [1100, 34],
  garoua: [2100, 80],
  ndjamena: [3600, 170],
  moundou: [3100, 150],
  sarh: [3500, 170],
  bangui: [3000, 190],
};
const CITY_ROUTES = {
  Douala: 'douala', 'Edéa': 'edea', Kribi: 'kribi', 'Yaoundé': 'yaounde', Mbalmayo: 'mbalmayo', Nkongsamba: 'nkongsamba',
  Penja: 'penja', Dibombari: 'dibombari', Tiko: 'tiko', Bafoussam: 'bafoussam', Dschang: 'dschang', Foumban: 'foumban',
  Bamenda: 'bamenda', Bertoua: 'bertoua', Garoua: 'garoua', "N'Djamena": 'ndjamena', Moundou: 'moundou', Sarh: 'sarh', Bangui: 'bangui',
};

// Lieux de sortie autres que les clients.
const TERMINALS = [
  ['Terminal à conteneurs du port de Douala', 'Môle 13, port autonome de Douala', 'douala'],
  ['Terminal à conteneurs du port de Kribi', 'Port en eau profonde de Kribi, Mboro', 'kribi'],
];
const OTHER_YARDS = [
  ['Dépôt de conteneurs vides de Bonabéri', 'Bonabéri, zone portuaire', 'douala'],
  ['Parc à conteneurs de Logbaba', 'Logbaba, route de Yassa', 'douala'],
];
const CUSTOMS_VISITS = [
  ['Scanner des douanes', 'Visite au scanner des douanes', 'Port autonome de Douala, porte 6'],
  ["Magasin de visite de la douane", 'Visite physique de la douane', 'Bonanjo, enceinte portuaire'],
  ['Laboratoire phytosanitaire', 'Contrôle phytosanitaire avant embarquement', 'Bonabéri, poste phytosanitaire'],
];

// Observations courantes à la sortie (au moins 3 caractères, comme l'exige l'application).
const EXIT_NOTES = [
  'RAS',
  'RAS',
  'RAS',
  'Plomb vérifié avec le chauffeur.',
  'Conteneur inspecté au départ, RAS.',
  'Légère bosse sur la porte gauche, signalée au client.',
  'Livraison à confirmer par appel du réceptionnaire.',
  'Conteneur lavé avant enlèvement.',
];
const CANCEL_REASONS = [
  'Erreur de saisie : mauvais véhicule sélectionné.',
  'Sortie enregistrée sur le mauvais conteneur.',
  'Chauffeur remplacé au dernier moment, sortie ressaisie.',
];

// Stations-service : en ville et sur les corridors.
const STATIONS_DOUALA = ['Tradex Bonabéri', 'TotalEnergies Akwa', 'MRS Ndokoti', 'Tradex Bassa', 'OLA Energy Village', 'Neptune Oil Bonabéri'];
const STATIONS_ROUTE = {
  kribi: ['Tradex Edéa', 'TotalEnergies Kribi'],
  yaounde: ['Tradex Edéa', 'TotalEnergies Mvan'],
  mbalmayo: ['TotalEnergies Mvan'],
  bafoussam: ['Tradex Bafoussam', 'TotalEnergies Mbouda'],
  dschang: ['Tradex Bafoussam'],
  foumban: ['Tradex Bafoussam'],
  bamenda: ['TotalEnergies Bamenda'],
  bertoua: ['Tradex Bertoua', 'TotalEnergies Ayos'],
  garoua: ['TotalEnergies Ngaoundéré', 'Tradex Garoua'],
  ndjamena: ['TotalEnergies Ngaoundéré', 'Tradex Garoua', 'Station Kousséri'],
  moundou: ['TotalEnergies Ngaoundéré', 'Station Touboro'],
  sarh: ['TotalEnergies Ngaoundéré', 'Station Moundou Centre'],
  bangui: ['Tradex Bertoua', 'Station Garoua-Boulaï', 'Station Baboua'],
};
// Stations hors réseau (prix au litre anormal sur un corridor).
const STATIONS_OFF_NETWORK = ['Revendeur Garoua-Boulaï', 'Dépôt informel Kousséri'];

// Prix public du gasoil au Cameroun (FCFA / litre).
const DIESEL_PRICE = 828;

module.exports = {
  CLIENTS,
  CLIENT_GOODS,
  DRIVERS,
  TRUCK_MODELS,
  PLATE_REGIONS,
  SHIPPING_LINES,
  VESSELS,
  EXPORT_GOODS,
  IMPORT_GOODS,
  PERSONAL_GOODS,
  ROUTES,
  CITY_ROUTES,
  TERMINALS,
  OTHER_YARDS,
  CUSTOMS_VISITS,
  EXIT_NOTES,
  CANCEL_REASONS,
  STATIONS_DOUALA,
  STATIONS_ROUTE,
  STATIONS_OFF_NETWORK,
  DIESEL_PRICE,
};
