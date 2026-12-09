; DocuView - Windows "Open with" integration (included automatically by electron-builder).
; It ONLY makes DocuView appear in "Open with" and in Settings > Default apps.
; It never sets DocuView as the default app: the user stays in control.
; Written to HKCU, so no administrator rights are needed.
; Keep the extension list in sync with src/renderer/js/app.js (checked by tests/associations.test.cjs).

!macro DV_PROGID PROGID TITLE
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" "${TITLE}"
  WriteRegStr HKCU "Software\Classes\${PROGID}\DefaultIcon" "" "$INSTDIR\DocuView.exe,0"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open" "FriendlyAppName" "DocuView"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" '"$INSTDIR\DocuView.exe" "%1"'
!macroend

!macro DV_EXT EXT PROGID
  WriteRegStr HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}" ""
  WriteRegStr HKCU "Software\Classes\Applications\DocuView.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr HKCU "Software\DocuView\Capabilities\FileAssociations" ".${EXT}" "${PROGID}"
!macroend

!macro DV_UNEXT EXT PROGID
  DeleteRegValue HKCU "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
!macroend

!macro customInstall
  WriteRegStr HKCU "Software\Classes\Applications\DocuView.exe" "FriendlyAppName" "DocuView"
  WriteRegStr HKCU "Software\Classes\Applications\DocuView.exe\DefaultIcon" "" "$INSTDIR\DocuView.exe,0"
  WriteRegStr HKCU "Software\Classes\Applications\DocuView.exe\shell\open\command" "" '"$INSTDIR\DocuView.exe" "%1"'
  WriteRegStr HKCU "Software\DocuView\Capabilities" "ApplicationName" "DocuView"
  WriteRegStr HKCU "Software\DocuView\Capabilities" "ApplicationDescription" "Lightweight document viewer"
  WriteRegStr HKCU "Software\RegisteredApplications" "DocuView" "Software\DocuView\Capabilities"
  !insertmacro DV_PROGID DocuView.PDF "PDF Document"
  !insertmacro DV_EXT pdf DocuView.PDF
  !insertmacro DV_PROGID DocuView.Word "Word Document"
  !insertmacro DV_EXT docx DocuView.Word
  !insertmacro DV_EXT doc DocuView.Word
  !insertmacro DV_EXT docm DocuView.Word
  !insertmacro DV_EXT dotx DocuView.Word
  !insertmacro DV_PROGID DocuView.Excel "Excel Spreadsheet"
  !insertmacro DV_EXT xlsx DocuView.Excel
  !insertmacro DV_EXT xls DocuView.Excel
  !insertmacro DV_EXT xlsm DocuView.Excel
  !insertmacro DV_EXT xltx DocuView.Excel
  !insertmacro DV_PROGID DocuView.PowerPoint "PowerPoint Presentation"
  !insertmacro DV_EXT pptx DocuView.PowerPoint
  !insertmacro DV_EXT pptm DocuView.PowerPoint
  !insertmacro DV_EXT ppsx DocuView.PowerPoint
  !insertmacro DV_EXT potx DocuView.PowerPoint
  !insertmacro DV_PROGID DocuView.OpenDocument "OpenDocument File"
  !insertmacro DV_EXT odt DocuView.OpenDocument
  !insertmacro DV_EXT ods DocuView.OpenDocument
  !insertmacro DV_EXT odp DocuView.OpenDocument
  !insertmacro DV_EXT ott DocuView.OpenDocument
  !insertmacro DV_EXT ots DocuView.OpenDocument
  !insertmacro DV_EXT otp DocuView.OpenDocument
  !insertmacro DV_PROGID DocuView.RichText "Rich Text Document"
  !insertmacro DV_EXT rtf DocuView.RichText
  !insertmacro DV_PROGID DocuView.Data "CSV / TSV Data"
  !insertmacro DV_EXT csv DocuView.Data
  !insertmacro DV_EXT tsv DocuView.Data
  !insertmacro DV_PROGID DocuView.Text "Text Document"
  !insertmacro DV_EXT txt DocuView.Text
  !insertmacro DV_EXT log DocuView.Text
  !insertmacro DV_EXT ini DocuView.Text
  !insertmacro DV_EXT json DocuView.Text
  !insertmacro DV_EXT yml DocuView.Text
  !insertmacro DV_EXT yaml DocuView.Text
  !insertmacro DV_EXT xml DocuView.Text
  !insertmacro DV_EXT js DocuView.Text
  !insertmacro DV_EXT ts DocuView.Text
  !insertmacro DV_EXT css DocuView.Text
  !insertmacro DV_EXT py DocuView.Text
  !insertmacro DV_EXT c DocuView.Text
  !insertmacro DV_EXT cpp DocuView.Text
  !insertmacro DV_EXT sql DocuView.Text
  !insertmacro DV_EXT sh DocuView.Text
  !insertmacro DV_EXT toml DocuView.Text
  !insertmacro DV_EXT srt DocuView.Text
  !insertmacro DV_PROGID DocuView.Markdown "Markdown Document"
  !insertmacro DV_EXT md DocuView.Markdown
  !insertmacro DV_EXT markdown DocuView.Markdown
  !insertmacro DV_PROGID DocuView.Html "HTML Document"
  !insertmacro DV_EXT html DocuView.Html
  !insertmacro DV_EXT htm DocuView.Html
  !insertmacro DV_PROGID DocuView.Epub "EPUB Book"
  !insertmacro DV_EXT epub DocuView.Epub
  !insertmacro DV_PROGID DocuView.Image "Image"
  !insertmacro DV_EXT png DocuView.Image
  !insertmacro DV_EXT jpg DocuView.Image
  !insertmacro DV_EXT jpeg DocuView.Image
  !insertmacro DV_EXT gif DocuView.Image
  !insertmacro DV_EXT webp DocuView.Image
  !insertmacro DV_EXT bmp DocuView.Image
  !insertmacro DV_EXT svg DocuView.Image
  !insertmacro DV_EXT avif DocuView.Image
  !insertmacro DV_EXT ico DocuView.Image
  !insertmacro DV_EXT jfif DocuView.Image
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  !insertmacro DV_UNEXT pdf DocuView.PDF
  DeleteRegKey HKCU "Software\Classes\DocuView.PDF"
  !insertmacro DV_UNEXT docx DocuView.Word
  !insertmacro DV_UNEXT doc DocuView.Word
  !insertmacro DV_UNEXT docm DocuView.Word
  !insertmacro DV_UNEXT dotx DocuView.Word
  DeleteRegKey HKCU "Software\Classes\DocuView.Word"
  !insertmacro DV_UNEXT xlsx DocuView.Excel
  !insertmacro DV_UNEXT xls DocuView.Excel
  !insertmacro DV_UNEXT xlsm DocuView.Excel
  !insertmacro DV_UNEXT xltx DocuView.Excel
  DeleteRegKey HKCU "Software\Classes\DocuView.Excel"
  !insertmacro DV_UNEXT pptx DocuView.PowerPoint
  !insertmacro DV_UNEXT pptm DocuView.PowerPoint
  !insertmacro DV_UNEXT ppsx DocuView.PowerPoint
  !insertmacro DV_UNEXT potx DocuView.PowerPoint
  DeleteRegKey HKCU "Software\Classes\DocuView.PowerPoint"
  !insertmacro DV_UNEXT odt DocuView.OpenDocument
  !insertmacro DV_UNEXT ods DocuView.OpenDocument
  !insertmacro DV_UNEXT odp DocuView.OpenDocument
  !insertmacro DV_UNEXT ott DocuView.OpenDocument
  !insertmacro DV_UNEXT ots DocuView.OpenDocument
  !insertmacro DV_UNEXT otp DocuView.OpenDocument
  DeleteRegKey HKCU "Software\Classes\DocuView.OpenDocument"
  !insertmacro DV_UNEXT rtf DocuView.RichText
  DeleteRegKey HKCU "Software\Classes\DocuView.RichText"
  !insertmacro DV_UNEXT csv DocuView.Data
  !insertmacro DV_UNEXT tsv DocuView.Data
  DeleteRegKey HKCU "Software\Classes\DocuView.Data"
  !insertmacro DV_UNEXT txt DocuView.Text
  !insertmacro DV_UNEXT log DocuView.Text
  !insertmacro DV_UNEXT ini DocuView.Text
  !insertmacro DV_UNEXT json DocuView.Text
  !insertmacro DV_UNEXT yml DocuView.Text
  !insertmacro DV_UNEXT yaml DocuView.Text
  !insertmacro DV_UNEXT xml DocuView.Text
  !insertmacro DV_UNEXT js DocuView.Text
  !insertmacro DV_UNEXT ts DocuView.Text
  !insertmacro DV_UNEXT css DocuView.Text
  !insertmacro DV_UNEXT py DocuView.Text
  !insertmacro DV_UNEXT c DocuView.Text
  !insertmacro DV_UNEXT cpp DocuView.Text
  !insertmacro DV_UNEXT sql DocuView.Text
  !insertmacro DV_UNEXT sh DocuView.Text
  !insertmacro DV_UNEXT toml DocuView.Text
  !insertmacro DV_UNEXT srt DocuView.Text
  DeleteRegKey HKCU "Software\Classes\DocuView.Text"
  !insertmacro DV_UNEXT md DocuView.Markdown
  !insertmacro DV_UNEXT markdown DocuView.Markdown
  DeleteRegKey HKCU "Software\Classes\DocuView.Markdown"
  !insertmacro DV_UNEXT html DocuView.Html
  !insertmacro DV_UNEXT htm DocuView.Html
  DeleteRegKey HKCU "Software\Classes\DocuView.Html"
  !insertmacro DV_UNEXT epub DocuView.Epub
  DeleteRegKey HKCU "Software\Classes\DocuView.Epub"
  !insertmacro DV_UNEXT png DocuView.Image
  !insertmacro DV_UNEXT jpg DocuView.Image
  !insertmacro DV_UNEXT jpeg DocuView.Image
  !insertmacro DV_UNEXT gif DocuView.Image
  !insertmacro DV_UNEXT webp DocuView.Image
  !insertmacro DV_UNEXT bmp DocuView.Image
  !insertmacro DV_UNEXT svg DocuView.Image
  !insertmacro DV_UNEXT avif DocuView.Image
  !insertmacro DV_UNEXT ico DocuView.Image
  !insertmacro DV_UNEXT jfif DocuView.Image
  DeleteRegKey HKCU "Software\Classes\DocuView.Image"
  DeleteRegKey HKCU "Software\Classes\Applications\DocuView.exe"
  DeleteRegKey HKCU "Software\DocuView"
  DeleteRegValue HKCU "Software\RegisteredApplications" "DocuView"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
