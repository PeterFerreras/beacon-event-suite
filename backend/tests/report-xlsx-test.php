<?php
declare(strict_types=1);
require_once __DIR__.'/../src/report-xlsx.php';
function check(bool $condition,string $message): void {
    if(!$condition)throw new RuntimeException($message);
}
$data=[
    'title'=>'Reporte de asistencia por evento',
    'event'=>['name'=>'Evento de prueba','starts_on'=>'2026-12-11','location'=>'Auditorio'],
    'columns'=>[['evento','Evento'],['cedula','Documento'],['nombre','Nombre'],['telefono','Teléfono'],['confirmacion','Confirmación'],['esVisitante','Externo'],['registradoPor','Registrado por'],['entradaPor','Entrada registrada por']],
    'rows'=>[
        ['cedula'=>'00101234567','nombre'=>'Ángela Muñoz','telefono'=>'809-555-0123','confirmacion'=>'aceptado','esVisitante'=>false,'registradoPor'=>'María Operadora','entradaPor'=>'José Recepción'],
        ['cedula'=>'00012345678','nombre'=>'=1+1','confirmacion'=>'pendiente','esVisitante'=>true]
    ]
];
foreach([$data,array_replace($data,['rows'=>[]]),['title'=>'Visitantes','columns'=>[['cedula','Documento'],['nombre','Nombre']],'rows'=>[['cedula'=>'00101234567','nombre'=>'Ángela Muñoz']]]] as $i=>$test){
    $file=tempnam(sys_get_temp_dir(),'report-xlsx-');
    try {
        file_put_contents($file,build_report_xlsx($test));
        $zip=new ZipArchive();
        check($zip->open($file)===true,'Invalid XLSX ZIP');
        foreach(['[Content_Types].xml','_rels/.rels','xl/workbook.xml','xl/_rels/workbook.xml.rels','xl/styles.xml','xl/worksheets/sheet1.xml'] as $part){
            $xml=$zip->getFromName($part);
            check(is_string($xml)&&simplexml_load_string($xml)!==false,'Missing or invalid XML: '.$part);
        }
        $sheet=$zip->getFromName('xl/worksheets/sheet1.xml');
        check(str_contains($sheet,'<autoFilter')&&str_contains($sheet,'state="frozen"'),'Missing filters or frozen headers');
        if($i!==1){
            check(str_contains($sheet,'00101234567')&&str_contains($sheet,'Ángela Muñoz'),'Document or accents lost');
            check(str_contains($sheet,'r="B7" s="6" t="inlineStr"'),'Document not stored as text');
        }
        if($i===0){
            check(str_contains($sheet,'Registrado por')&&str_contains($sheet,'María Operadora')&&str_contains($sheet,'José Recepción'),'Registration or entrance operator missing');
            check(str_contains($sheet,'=1+1')&&!str_contains($sheet,'<f>'),'Formula injection protection failed');
            check(str_contains($sheet,'Teléfono')&&str_contains($sheet,'809-555-0123')&&str_contains($sheet,'r="D7" s="6" t="inlineStr"'),'Phone missing or not stored as text');
        }
        $zip->close();
    }finally{unlink($file);}
}
echo "XLSX tests passed.\n";
