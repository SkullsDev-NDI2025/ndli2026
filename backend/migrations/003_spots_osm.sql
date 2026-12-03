-- Spots issus d'OpenStreetMap (© les contributeurs OpenStreetMap, licence ODbL).
-- Extraction Overpass du 2026-12-03, France (métropole et outre-mer) :
--   wr[sport=surfing] sans club/bâtiment/site web/téléphone/adresse (zones de surf),
--   node[sport=surfing] sans commerce/équipement/club/loisir/site web/téléphone/adresse,
--   nwr[leisure=surf_spot].
-- 43 résultats, triés à la main : retirés les objets sans nom, les écoles et commerces,
-- les piscines et parcs aquatiques, les noms génériques et les doublons ; noms nettoyés.
-- Régions : géocodage inverse Nominatim, corrigé à la main si besoin.

-- Référence OSM ("way/123", "node/456") : attribution, et pas de double import.
ALTER TABLE spots ADD COLUMN osm_ref TEXT;
CREATE UNIQUE INDEX spots_osm_ref ON spots (osm_ref) WHERE osm_ref IS NOT NULL;

-- Correction d'orthographe (migration 002).
UPDATE spots SET name = 'Les Culs Nus' WHERE name = 'Les Culs Nuls';

INSERT INTO spots (name, region, country, lat, lon, osm_ref) VALUES
    ('Plage de Porz ar Villiec',    'Locquirec, Finistère',                    'FR',  48.69414,   -3.64786, 'way/228737713'),
    ('Moguériec',                   'Moguériec, Finistère',                    'FR',  48.69348,   -4.08735, 'node/1390570470'),
    ('Plage du Moulin de la Rive',  'Locquirec, Finistère',                    'FR',  48.68735,   -3.67670, 'way/396094896'),
    ('Plage de Rochebonne',         'Saint-Malo, Ille-et-Vilaine',             'FR',  48.66611,   -1.99282, 'way/142301906'),
    ('Plage de Longchamp',          'Saint-Lunaire, Ille-et-Vilaine',          'FR',  48.63680,   -2.12229, 'way/290703254'),
    ('La Grève Blanche',            'Plouguerneau, Finistère',                 'FR',  48.62958,   -4.52962, 'node/7148158745'),
    ('Plage du Minou',              'Plouzané, Finistère',                     'FR',  48.33823,   -4.61689, 'way/401782732'),
    ('Pen Hat',                     'Camaret-sur-Mer, Finistère',              'FR',  48.27548,   -4.61807, 'node/7204452693'),
    ('Baie des Trépassés',          'Plogoff, Finistère',                      'FR',  48.04640,   -4.70696, 'node/7204448240'),
    ('Cabestan',                    'Audierne, Finistère',                     'FR',  48.01201,   -4.59772, 'node/7204468674'),
    ('Plage de Kersidan',           'Saint-Philibert, Finistère',              'FR',  47.79623,   -3.82204, 'way/259338899'),
    ('Plage de Dourveil',           'Saint-Philibert, Finistère',              'FR',  47.79367,   -3.81195, 'way/259338900'),
    ('La Grande Plage',             'Plouharnel, Morbihan',                    'FR',  47.58317,   -3.14987, 'way/38708840'),
    ('Mascaret de Saint-Pardon',    'Izon, Gironde',                           'FR',  44.92340,   -0.31888, 'node/7846586586'),
    ('Le Grand Crohot',             'Lège-Cap-Ferret, Gironde',                'FR',  44.79801,   -1.23988, 'way/98871897'),
    ('Le Truc Vert',                'Lège-Cap-Ferret, Gironde',                'FR',  44.71352,   -1.25865, 'way/98874326'),
    ('La Nord',                     'Biscarrosse, Landes',                     'FR',  44.44900,   -1.25690, 'node/2785641712'),
    ('Les Sablettes',               'La Seyne-sur-Mer, Var',                   'FR',  43.07781,    5.89084, 'node/5979660050'),
    ('Plage de la Chapelle',        'Anse-Bertrand, Guadeloupe',               'FR',  16.47122,  -61.51486, 'way/256490471'),
    ('Spot du Souffleur',           'Port-Louis, Guadeloupe',                  'FR',  16.41953,  -61.53594, 'node/9831319123'),
    ('Spot du Helleux',             'Sainte-Anne, Guadeloupe',                 'FR',  16.24127,  -61.33848, 'way/1009395310'),
    ('La Digue',                    'Papeete, Polynésie française',            'FR', -17.53435, -149.58443, 'node/1422600097'),
    ('Teahupoo',                    'Taiarapu-Ouest, Polynésie française',     'FR', -17.86673, -149.25370, 'node/1422606718');
