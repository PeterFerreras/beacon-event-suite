<?php
declare(strict_types=1);

require __DIR__.'/../src/dominican-locations.php';

function location_expect(bool $condition, string $message): void {
    if (!$condition) throw new RuntimeException($message);
}

$locations = dominican_locations();
location_expect(count($locations) === 32, 'The catalog must contain Distrito Nacional and 31 provinces.');
foreach (['Distrito Nacional', 'Santo Domingo', 'Santiago', 'La Altagracia'] as $province) {
    location_expect(isset($locations[$province]), "Missing province: {$province}");
}
foreach ($locations as $province => $places) {
    location_expect($places !== [], "Province without places: {$province}");
    location_expect(count($places) === count(array_unique($places)), "Duplicate places in: {$province}");
}
location_expect(valid_dominican_location('Santo Domingo', 'Santo Domingo Este (Municipio)'), 'A valid municipality must pass.');
location_expect(valid_dominican_location('La Altagracia', 'Verón Punta Cana (Distrito municipal)'), 'A valid municipal district must pass.');
location_expect(!valid_dominican_location('Santiago', 'Santo Domingo Este (Municipio)'), 'A place under the wrong province must fail.');

echo "Catálogo territorial dominicano correcto.\n";
