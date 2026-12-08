<?php
declare(strict_types=1);

use Endroid\QrCode\ErrorCorrectionLevel;
use Endroid\QrCode\Label\Font\OpenSans;
use Endroid\QrCode\QrCode;
use Endroid\QrCode\Writer\PngWriter;

function registration_pass_image(array $event, array $guest, string $passUrl, bool $showInstitutionLogos): string {
    $width = 560;
    $font = (new OpenSans())->getPath();
    $textWidth = static function (string $text, int $size) use ($font): int {
        $bounds = imagettfbbox($size, 0, $font, $text);
        return $bounds[2] - $bounds[0];
    };
    $lines = [];
    $details = implode(' · ', array_filter([$guest['position'] ?? '', $guest['institution'] ?? ''], 'strlen'));
    foreach ([[$event['name'], 16], [$guest['name'], 24], [$details, 14]] as [$text, $size]) {
        $line = '';
        $words = preg_split('/\s+/u', trim($text), -1, PREG_SPLIT_NO_EMPTY) ?: [];
        foreach ($words as $word) {
            $candidate = $line === '' ? $word : $line . ' ' . $word;
            if ($line !== '' && $textWidth($candidate, $size) > $width - 80) {
                $lines[] = [$line, $size];
                $line = $word;
            } else {
                $line = $candidate;
            }
        }
        if ($line !== '') $lines[] = [$line, $size];
    }
    $assets = __DIR__ . '/../../public';
    if (!is_file($assets . '/logo-asde.png')) $assets = __DIR__ . '/../..';
    $logos = [];
    if ($showInstitutionLogos) {
        foreach (['logo-asde.png', 'logo-cf.png'] as $file) {
            if (is_file($assets . '/' . $file)) $logos[] = imagecreatefrompng($assets . '/' . $file);
        }
    }

    $top = $logos ? 114 : 64;
    $qrSize = 360;
    $qrY = $top + count($lines) * 38 + 12;
    $height = $qrY + $qrSize + 78;
    $canvas = imagecreatetruecolor($width, $height);
    $white = imagecolorallocate($canvas, 255, 255, 255);
    $ink = imagecolorallocate($canvas, 23, 37, 84);
    $accent = imagecolorallocate($canvas, 11, 95, 172);
    imagefill($canvas, 0, 0, $white);
    imagefilledrectangle($canvas, 0, 0, $width - 1, 5, $accent);

    foreach ($logos as $index => $logo) {
        $scale = min(120 / imagesx($logo), 68 / imagesy($logo));
        $logoWidth = (int) round(imagesx($logo) * $scale);
        $logoHeight = (int) round(imagesy($logo) * $scale);
        $center = (int) round($width * ($index + 1) / (count($logos) + 1));
        imagecopyresampled($canvas, $logo, $center - intdiv($logoWidth, 2), 52 - intdiv($logoHeight, 2),
            0, 0, $logoWidth, $logoHeight, imagesx($logo), imagesy($logo));
    }
    $centerText = static function (string $text, int $size, int $y, int $color) use ($canvas, $font, $textWidth, $width): void {
        while ($size > 12 && $textWidth($text, $size) > $width - 60) $size--;
        if ($textWidth($text, $size) > $width - 60) {
            $characters = preg_split('//u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: [];
            do {
                array_pop($characters);
                $text = implode($characters) . '…';
            } while ($textWidth($text, $size) > $width - 60);
        }
        imagettftext($canvas, $size, 0, intdiv($width - $textWidth($text, $size), 2), $y, $color, $font, $text);
    };
    $centerText('Pase de acceso', 13, $top - 12, $accent);
    foreach ($lines as $index => [$line, $size]) {
        $centerText($line, $size, $top + 26 + $index * 38, $ink);
    }

    $qr = (new PngWriter())->write(new QrCode(
        data: $passUrl,
        errorCorrectionLevel: ErrorCorrectionLevel::Medium,
        size: 280,
        margin: 40,
    ))->getImage();
    imagecopy($canvas, $qr, intdiv($width - $qrSize, 2), $qrY, 0, 0, $qrSize, $qrSize);
    $centerText('Código de validación', 11, $height - 43, $accent);
    $centerText($guest['pass_code'], 15, $height - 16, $ink);

    ob_start();
    try {
        if (!imagepng($canvas)) throw new RuntimeException('No se pudo generar el pase PNG.');
        return ob_get_contents();
    } finally {
        ob_end_clean();
    }
}
