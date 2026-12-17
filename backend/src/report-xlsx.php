<?php
declare(strict_types=1);

// A real Office Open XML workbook; no extra Composer dependencies required.
function report_xlsx_xml(string $value): string {
    $value=preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/','',$value)??'';
    return htmlspecialchars($value,ENT_XML1|ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
}
function report_xlsx_col(int $i): string {
    $name='';
    for($i++;$i>0;$i=intdiv($i-1,26))$name=chr(65+(($i-1)%26)).$name;
    return $name;
}
function report_xlsx_cell(string $ref,mixed $value,int $style,bool $number=false): string {
    $value=is_bool($value)?($value?'Sí':'No'):(string)($value??'');
    if($number)return '<c r="'.$ref.'" s="'.$style.'"><v>'.(int)$value.'</v></c>';
    // Explicit inline strings preserve leading zeros and prevent formula interpretation.
    return '<c r="'.$ref.'" s="'.$style.'" t="inlineStr"><is><t xml:space="preserve">'.report_xlsx_xml($value).'</t></is></c>';
}
function report_xlsx_zip(array $parts): string {
    // ZIP STORE format, interoperable with Excel, even when ext-zip is unavailable.
    $body='';$directory='';
    foreach($parts as $name=>$content){
        $offset=strlen($body);$len=strlen($content);$crc=crc32($content);$n=strlen($name);
        $body.=pack('VvvvvvVVVvv',0x04034b50,20,0,0,0,33,$crc,$len,$len,$n,0).$name.$content;
        $directory.=pack('VvvvvvvVVVvvvvvVV',0x02014b50,20,20,0,0,0,33,$crc,$len,$len,$n,0,0,0,0,0,$offset).$name;
    }
    return $body.$directory.pack('VvvvvVVv',0x06054b50,0,0,count($parts),count($parts),strlen($directory),strlen($body),0);
}
function build_report_xlsx(array $data): string {
    $columns=array_values(array_filter($data['columns'],fn($c)=>!isset($data['event'])||!in_array($c[0],['evento','fecha','lugar'],true)));
    array_unshift($columns,['#','N.º']);
    $labels=['cedula'=>'Documento','nombre'=>'Nombre completo','institucion'=>'Institución','area'=>'Área','telefono'=>'Teléfono','confirmacion'=>'Confirmación','esVisitante'=>'Visitante externo','acompanantes'=>'Acompañantes'];
    $sizes=['#'=>7,'cedula'=>17,'nombre'=>32,'cargo'=>22,'institucion'=>43,'correo'=>40,'tipo'=>18,'confirmacion'=>20,'llegada'=>22,'entrada'=>22,'salida'=>22,'esVisitante'=>19,'area'=>22,'telefono'=>19,'motivo'=>42,'funcionPrensa'=>23,'medioPrensa'=>40,'estadoPrensa'=>23,'registradoPor'=>32,'entradaPor'=>32,'status'=>18,'acompanantes'=>19];
    $last=report_xlsx_col(count($columns)-1);$lastRow=6+count($data['rows']);
    $rowXml='';
    $e=$data['event']??null;
    $meta=['COSTA DEL FARO | Registro de Eventos y Visitas',(string)$data['title'],'Generado: '.date('Y-m-d H:i:s').'  |  Registros: '.count($data['rows']),$e?'Evento: '.($e['name']??''):'Historial general de visitantes',$e?'Fecha: '.($e['report_scope']??$e['starts_on']??'').'  |  Lugar: '.($e['location']??'').(!empty($e['report_filter_label'])?'  |  '.$e['report_filter_label']:''):''];
    foreach($meta as $i=>$value){
        $r=$i+1;$style=[1,2,3,4,4][$i];$height=[27,30,21,24,48][$i];
        $rowXml.='<row r="'.$r.'" ht="'.$height.'" customHeight="1">';
        foreach($columns as $j=>$unused)$rowXml.=report_xlsx_cell(report_xlsx_col($j).$r,$j===0?$value:'',$style);
        $rowXml.='</row>';
    }
    $rowXml.='<row r="6" ht="30" customHeight="1">';
    foreach($columns as $i=>$col)$rowXml.=report_xlsx_cell(report_xlsx_col($i).'6',$labels[$col[0]]??$col[1],5);
    $rowXml.='</row>';
    foreach($data['rows'] as $i=>$record){
        $r=$i+7;$cells='';$lines=1;
        foreach($columns as $j=>$col){
            $key=$col[0];$value=$key==='#'?$i+1:($record[$key]??'');
            if(is_bool($value))$value=$value?'Sí':'No';
            if($key==='confirmacion')$value=['aceptado'=>'Confirmado','rechazado'=>'Rechazado','pendiente'=>'Pendiente','tentativo'=>'Tentativo'][$value]??$value;
            if($key==='esVisitante'&&$value==='Si')$value='Sí';
            $value=is_scalar($value)?$value:json_encode($value,JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
            $width=$sizes[$key]??24;$length=function_exists('mb_strlen')?mb_strlen((string)$value,'UTF-8'):strlen((string)$value);
            $lines=max($lines,(int)ceil($length/max(1,$width-3)));
            $style=$key==='#'?($i%2?9:8):($i%2?7:6);
            $cells.=report_xlsx_cell(report_xlsx_col($j).$r,$value,$style,$key==='#');
        }
        $height=min(409,max(21,$lines*15+7));
        $rowXml.='<row r="'.$r.'" ht="'.$height.'" customHeight="1">'.$cells.'</row>';
    }
    $cols='';foreach($columns as $i=>$col){$n=$i+1;$cols.='<col min="'.$n.'" max="'.$n.'" width="'.($sizes[$col[0]]??24).'" customWidth="1"/>';}
    $merges='';for($i=1;$i<=5;$i++)$merges.='<mergeCell ref="A'.$i.':'.$last.$i.'"/>';
    $xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    $main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    $rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    $pkg='http://schemas.openxmlformats.org/package/2006/relationships';
    $sheet=$xml.'<worksheet xmlns="'.$main.'"><dimension ref="A1:'.$last.$lastRow.'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="2" ySplit="6" topLeftCell="C7" activePane="bottomRight" state="frozen"/><selection pane="topRight" activeCell="C1" sqref="C1"/><selection pane="bottomLeft" activeCell="A7" sqref="A7"/><selection pane="bottomRight" activeCell="C7" sqref="C7"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="21"/><cols>'.$cols.'</cols><sheetData>'.$rowXml.'</sheetData><autoFilter ref="A6:'.$last.$lastRow.'"/><mergeCells count="5">'.$merges.'</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="1" orientation="landscape"/></worksheet>';
    $styles=$xml.'<styleSheet xmlns="'.$main.'">'
        .'<fonts count="5"><font><sz val="11"/><color rgb="FF142339"/><name val="Calibri"/></font><font><b/><sz val="12"/><color rgb="FFFFBF38"/><name val="Calibri"/></font><font><b/><sz val="18"/><color rgb="FF0A213D"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>'
        .'<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0A213D"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F2FC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F6FB"/><bgColor indexed="64"/></patternFill></fill></fills>'
        .'<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFDCE5EF"/></left><right style="thin"><color rgb="FFDCE5EF"/></right><top style="thin"><color rgb="FFDCE5EF"/></top><bottom style="thin"><color rgb="FFDCE5EF"/></bottom><diagonal/></border></borders>'
        .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10">';
    foreach([[0,0,0,0],[1,2,0,0],[2,4,0,0],[3,4,0,0],[0,3,0,0],[4,2,1,0],[0,4,1,49],[0,5,1,49],[0,4,1,0],[0,5,1,0]] as $i=>$fmt){
        [$font,$fill,$border,$num]=$fmt;$styles.='<xf numFmtId="'.$num.'" fontId="'.$font.'" fillId="'.$fill.'" borderId="'.$border.'" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" wrapText="1" horizontal="'.($i>=8?'center':'left').'"/></xf>';
    }
    $styles.='</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return report_xlsx_zip([
        '[Content_Types].xml'=>$xml.'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        '_rels/.rels'=>$xml.'<Relationships xmlns="'.$pkg.'"><Relationship Id="rId1" Type="'.$rel.'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml'=>$xml.'<workbook xmlns="'.$main.'" xmlns:r="'.$rel.'"><bookViews><workbookView/></bookViews><sheets><sheet name="Reporte" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">Reporte!$1:$6</definedName></definedNames></workbook>',
        'xl/_rels/workbook.xml.rels'=>$xml.'<Relationships xmlns="'.$pkg.'"><Relationship Id="rId1" Type="'.$rel.'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'.$rel.'/styles" Target="styles.xml"/></Relationships>',
        'xl/worksheets/sheet1.xml'=>$sheet,
        'xl/styles.xml'=>$styles
    ]);
}
