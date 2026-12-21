-- Addresses and emails QuickBooks has on invoices and estimates, for shop
-- customers whose name matches exactly. Only fills blanks.
update public.customers c set
  contact = coalesce(c.contact, v.contact),
  address = v.address, city = v.city, state = v.state, zip = v.zip
from (values
  ('5 North Ag Services, LLC',         'Dustin Andreasen',  '2905 325th Avenue',     'St. Edward',   'NE', '68660'),
  ('Aaron Stuart',                     null,                '21217th Rd',            'Archer',       'NE', '68816'),
  ('Bressler Custom Farms, LLC',       'Austin Bressler',   '31620 169th St.',       'Granada',      'MN', '56039'),
  ('Fred Kungl',                       null,                '8380 Pearl Rd SE',      'Amsterdam',    'OH', '43903-9722'),
  ('HOBO Ag, LLC',                     'Nathan Hogan',      '1741 North Bluff Road', 'Hubbard',      'NE', '68741'),
  ('Kroeger Agri Drone Solutions LLC', 'Weston Kroeger',    '1862 6th Ave',          'Dannebrog',    'NE', '68831'),
  ('Reid Arens',                       null,                '55581 881rd',           'Hartington',   'NE', '68739'),
  ('Robert Peters',                    null,                '2658 N 130th Rd.',      'Cairo',        'NE', '68824'),
  ('Sunny Valley Aerial LLC',          'Evan Messersmith',  '10 Tate Ave',           'Hayes Center', 'NE', '69032')
) as v(name, contact, address, city, state, zip)
where c.name = v.name and c.address is null;

update public.customers c set email = v.email
from (values
  ('Aaron Stuart', 'aa.stuart13@gmail.com'),
  ('Bares Agri Drones, LLC', 'bares.agridrones@outlook.com'),
  ('Bressler Custom Farms, LLC', 'Austinbressler@gmail.com'),
  ('CB AG, LLC', 'Kylem@1883farms.com'),
  ('Chris Brosamle', 'Chris.b22@hotmail.com'),
  ('Fred Kungl', 'fkagronomics@gmail.com'),
  ('Garrett White', 'garrettwhite102@gmail.com'),
  ('Goth Custom Ag, LLC', 'dgoth@iastate.edu'),
  ('Grand Prairie Drone, LLC', 'toddhassebrook@gmail.com'),
  ('HOBO Ag, LLC', 'hogannathan14@yahoo.com'),
  ('L & C Elevated Ag, LLC', 'lotte@netins.net'),
  ('Matt Oltjenburns', 'mattoltjenbruns@icloud.com'),
  ('Motoplex', 'clayton@motoplexne.com'),
  ('R.A Loske', 'travis@redstarne.com'),
  ('REDAIR LLC', 'ryanjones@redstarne.com'),
  ('Reid Arens', 'rarens114@gmail.com'),
  ('Snakenberg Air LLC', 'natesnake96@gmail.com'),
  ('Spiderhawk, LLC', 'grant@redstarne.com'),
  ('Steve Olson', 'steveo.tnc@gmail.com'),
  ('Sunny Valley Aerial LLC', 'svaerial@outlook.com'),
  ('Terraplex', 'owenj@terraplexag.com'),
  ('Trade Loop AG', 'Troy@tradeloopllc.com'),
  ('VISION AG LLC', 'trenteller@visionag.biz')
) as v(name, email)
where c.name = v.name and c.email is null;
