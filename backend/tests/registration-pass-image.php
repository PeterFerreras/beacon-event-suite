<?php
declare(strict_types=1);
require __DIR__.'/../vendor/autoload.php';
require __DIR__.'/../src/registration-pass-image.php';
$png=registration_pass_image(['name'=>'CIAMI prueba'],['name'=>'Peter Isaac Ferreras Rivas','position'=>'Pastor','institution'=>'Institucion prueba','pass_code'=>str_repeat('a',32)],'https://example.invalid/pase/'.str_repeat('a',32),true);
$size=getimagesizefromstring($png);
if (!$size || $size[0]!==560 || $size[1]<500 || $size[2]!==IMAGETYPE_PNG) throw new RuntimeException('El pase PNG no es valido.');
if (strlen($png)<5000) throw new RuntimeException('El pase generado esta vacio.');
$lock=json_decode(file_get_contents(__DIR__.'/../composer.lock'),true,512,JSON_THROW_ON_ERROR);
if (($lock['platform-overrides']['php']??null)!=='8.2.0') throw new RuntimeException('El paquete debe resolverse para PHP 8.2 del hosting.');
echo 'OK: pase PNG real, QR y dependencias resueltas para PHP 8.2.'.PHP_EOL;
