<?php
declare(strict_types=1);

function dominican_locations(): array {
    static $locations = null;
    if (is_array($locations)) return $locations;

    $path = __DIR__.'/../config/dominican-locations.json';
    $json = is_file($path) ? file_get_contents($path) : false;
    $decoded = is_string($json) ? json_decode($json, true) : null;
    if (!is_array($decoded) || count($decoded) !== 32) {
        throw new RuntimeException('El catálogo territorial dominicano no está disponible.');
    }
    foreach ($decoded as $province => $places) {
        if (!is_string($province) || $province === '' || !is_array($places) || $places === []) {
            throw new RuntimeException('El catálogo territorial dominicano no es válido.');
        }
        foreach ($places as $place) {
            if (!is_string($place) || $place === '') {
                throw new RuntimeException('El catálogo territorial dominicano no es válido.');
            }
        }
    }
    return $locations = $decoded;
}

function valid_dominican_location(string $province, string $place): bool {
    $locations = dominican_locations();
    return in_array($place, $locations[$province] ?? [], true);
}

