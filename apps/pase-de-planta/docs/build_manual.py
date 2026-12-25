from pathlib import Path
import json
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_JUSTIFY, TA_LEFT
from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, PageBreak, Table, TableStyle, KeepTogether
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
ROOT=Path(__file__).parent
chapters=json.loads((ROOT/'manual_content.json').read_text())
OUT=ROOT/'../public/resources/Manual_Pase_de_Planta.pdf'
F=Path('/usr/share/fonts/truetype/dejavu')
for name,fn in [('Body','DejaVuSans.ttf'),('Bold','DejaVuSans-Bold.ttf')]: pdfmetrics.registerFont(TTFont(name,str(F/fn)))
pdfmetrics.registerFontFamily('Body',normal='Body',bold='Bold',italic='Body',boldItalic='Bold')
NAVY=colors.HexColor('#123c78'); BLUE=colors.HexColor('#2266a9'); INK=colors.HexColor('#142c43'); MUTED=colors.HexColor('#60778c'); PALE=colors.HexColor('#eff4f9'); LINE=colors.HexColor('#d7e1eb')
W,H=A4; M=43; CW=W-2*M; TOTAL=len(chapters)+2
styles={
 'body':ParagraphStyle('Body',fontName='Body',fontSize=9.7,leading=14.1,textColor=INK,alignment=TA_JUSTIFY,spaceAfter=9),
 'intro':ParagraphStyle('Intro',fontName='Body',fontSize=11,leading=16,textColor=MUTED,spaceAfter=17),
 'h1':ParagraphStyle('H1',fontName='Bold',fontSize=23,leading=28,textColor=NAVY,spaceAfter=12),
 'h2':ParagraphStyle('H2',fontName='Bold',fontSize=10.6,leading=14,textColor=NAVY,spaceBefore=6,spaceAfter=5,keepWithNext=True),
 'table':ParagraphStyle('Table',fontName='Body',fontSize=9,leading=12.4,textColor=INK),
 'th':ParagraphStyle('TH',fontName='Bold',fontSize=9,leading=12.4,textColor=colors.white),
 'note':ParagraphStyle('Note',fontName='Body',fontSize=9.1,leading=13,textColor=NAVY),
 'cover':ParagraphStyle('Cover',fontName='Bold',fontSize=36,leading=43,textColor=NAVY),
 'coversub':ParagraphStyle('CoverSub',fontName='Bold',fontSize=19,leading=26,textColor=NAVY,spaceAfter=20),
}
def p(t,kind='body'): return Paragraph(escape(t),styles[kind])
def bed(c,x,y,size=25):
 c.saveState();c.setStrokeColor(colors.white);c.setLineWidth(1.7)
 c.line(x,y,x,y+size*.7);c.line(x,y+size*.15,x+size,y+size*.15);c.line(x+size,y,x+size,y+size*.5)
 c.roundRect(x+size*.12,y+size*.23,size*.24,size*.18,2,stroke=1,fill=0)
 c.line(x+size*.4,y+size*.23,x+size*.4,y+size*.5);c.line(x+size*.4,y+size*.5,x+size*.9,y+size*.5)
 c.restoreState()
def chrome(c,doc):
 if doc.page == 1:
  c.saveState()
  c.setFillColor(NAVY);c.rect(0,0,W,H,fill=1,stroke=0)
  c.saveState();clip=c.beginPath();clip.rect(0,145,W,390);c.clipPath(clip,stroke=0)
  c.drawImage(str(ROOT/'assets/cover.png'),0,0,width=W,height=H,mask='auto');c.restoreState()
  c.setFillColor(colors.white);c.setFont('Bold',23);c.drawString(48,H-66,'MANUAL DE USO')
  c.setStrokeColor(colors.HexColor('#31e8ef'));c.setLineWidth(6);c.line(50,H-85,126,H-85)
  c.setFont('Bold',49);c.drawString(48,H-158,'Pase de Planta')
  c.setFont('Bold',15);c.drawString(50,H-197,'Registro colaborativo de Neurología')
  c.setFont('Body',12);c.drawString(50,H-221,'Hospital Regional Universitario de Málaga')
  c.setFont('Body',10);c.drawString(50,H-249,'Versión 0.3.1 · No introducir datos identificativos de pacientes')
  c.setFont('Bold',20);c.drawCentredString(W/2,100,'Rafael Bustamante Toledo')
  c.setFont('Body',13);c.drawCentredString(W/2,74,'Neurólogo vascular · Ictus GPS')
  # Searchable text layer for the illustrated cover.
  text=c.beginText(50,H-60);text.setFont('Body',10);text.setTextRenderMode(3);text.setLeading(14)
  for line in ['MANUAL DE USO','Pase de Planta','Registro colaborativo de Neurología','Hospital Regional Universitario de Málaga','Rafael Bustamante Toledo','Neurólogo vascular · Ictus GPS']:
   text.textLine(line)
  c.drawText(text)
  c.linkURL('https://rafaelbustamante.com',(45,40,W-45,135),relative=0,thickness=0)
  c.restoreState()
  return
 c.saveState();c.setFillColor(NAVY);c.rect(0,H-59,W,59,fill=1,stroke=0);bed(c,M,H-44,26)
 c.setFillColor(colors.white);c.setFont('Bold',11);c.drawString(M+39,H-25,'Pase de Planta')
 c.setFont('Body',8.4);c.drawString(M+39,H-41,'Neurología · Registro colaborativo')
 c.setFont('Body',8.4);c.drawRightString(W-M,H-34,'MANUAL DE USO · 0.3.1')
 c.setFillColor(colors.HexColor('#122f53'));c.rect(0,0,W,58,fill=1,stroke=0)
 c.drawImage(str(ROOT/'../public/resources/rafael.jpg'),22,15,width=28,height=28,mask='auto')
 c.setFillColor(colors.white);c.setFont('Bold',8.2);c.drawString(58,35,'Rafael Bustamante Toledo')
 c.setFillColor(colors.HexColor('#bed0e5'));c.setFont('Body',6.8);c.drawString(58,23,'Neurólogo vascular · Desarrollador de apps médicas')
 c.setFillColor(colors.white);c.setFont('Body',8);c.drawCentredString(W/2,28,f'{doc.page} / {TOTAL}')
 c.setFillColor(colors.HexColor('#c7d7e8'));c.setFont('Body',8);c.drawRightString(W-22,35,'Ictus GPS · Pase de Planta');c.drawRightString(W-22,23,'Versión 0.3.1')
 c.linkURL('https://rafaelbustamante.com',(22,12,270,46),relative=0,thickness=0)
 if doc.page>2:c.linkRect('', 'contents', (W/2-20,20,W/2+20,40),relative=0,thickness=0)
 c.restoreState()
class Doc(BaseDocTemplate):
 def afterFlowable(self,f):
  if isinstance(f,Paragraph) and hasattr(f,'bookmark'):
   key=f.bookmark;self.canv.bookmarkPage(key);self.canv.addOutlineEntry(f.getPlainText(),key,0)
   if key!='contents':self.notify('TOCEntry',(0,f.getPlainText(),self.page,key))
doc=Doc(str(OUT),pagesize=A4,leftMargin=M,rightMargin=M,topMargin=82,bottomMargin=65,title='Manual de uso · Pase de Planta colaborativa',author='Rafael Bustamante Toledo',subject='Versión 0.3.1 · Neurología · Hospital Regional Universitario de Málaga')
doc.addPageTemplates(PageTemplate(id='main',frames=[Frame(M,65,CW,H-147,id='body',leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)],onPage=chrome))
story=[Spacer(1,1),PageBreak()]
h=p('Índice navegable','h1');h.bookmark='contents';story.extend([h,p('Pulsa un capítulo o su número de página. Los marcadores del visor PDF permiten la misma navegación.','intro'),p('Pase de Planta 0.3.1 · Manual de uso · Actualizado el 26 de diciembre de 2026')])
toc=TableOfContents();toc.levelStyles=[ParagraphStyle('TOC',fontName='Body',fontSize=9.7,leading=14,textColor=NAVY,spaceBefore=3,leftIndent=0,rightIndent=24)];toc.dotsMinLevel=0;story.extend([toc,Spacer(1,24),p('Cómo utilizar este manual','h2'),p('Los capítulos describen los controles de la versión 0.3.1. Consulta la guía rápida del último capítulo durante el pase y utiliza los enlaces del pie para volver a este índice.')])
for i,ch in enumerate(chapters,1):
 story.append(PageBreak());h=p(f'{i:02d} · {ch["title"]}','h1');h.bookmark=f'ch{i}';story.extend([h,p(ch['intro'],'intro')])
 if ch.get('table'):
  t=ch['table'];rows=[[p(x,'th') for x in t['headers']]]+[[p(x,'table') for x in row] for row in t['rows']]
  table=Table(rows,colWidths=[CW*.31,CW*.69],hAlign='LEFT',repeatRows=1)
  table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),NAVY),('ROWBACKGROUNDS',(0,1),(-1,-1),[PALE,colors.white]),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),10),('RIGHTPADDING',(0,0),(-1,-1),10),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8),('LINEBELOW',(0,1),(-1,-1),.35,LINE)]));
  if i == 16:
   table.setStyle(TableStyle([('TOPPADDING',(0,0),(-1,-1),4),('BOTTOMPADDING',(0,0),(-1,-1),4)]))
  story.extend([table,Spacer(1,12)])
 for heading,text in ch.get('sections',[]): story.extend([p(heading,'h2'),p(text)])
 if ch.get('note'):
  n=Table([[p(ch['note'],'note')]],colWidths=[CW]);n.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),PALE),('LINEBEFORE',(0,0),(-1,-1),3,BLUE),('LEFTPADDING',(0,0),(-1,-1),12),('RIGHTPADDING',(0,0),(-1,-1),12),('TOPPADDING',(0,0),(-1,-1),10),('BOTTOMPADDING',(0,0),(-1,-1),10)]));story.extend([Spacer(1,8),n])
doc.multiBuild(story)
print(OUT)
from pypdf import PdfReader
r=PdfReader(OUT)
if len(r.pages)!=TOTAL:
 TOTAL=len(r.pages)
 doc.multiBuild(story)
 r=PdfReader(OUT)
print('Pages:',len(r.pages));print('Links:',sum(len(x.get('/Annots',[])) for x in r.pages))
assert len(r.pages)>=TOTAL
for i,page in enumerate(r.pages):
 text=page.extract_text();assert len(text)>(150 if i == 0 else 200),(i,len(text))
 assert 'piloto' not in text.lower(), f'Obsolete pilot wording on page {i+1}'
print('PDF text and pagination verified')
