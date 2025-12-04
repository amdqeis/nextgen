import xlsxwriter

def format(wb):
    return wb.add_format({
    'bold':True,
    'align':'center',
    'valign':'vcenter',
    'border':1
    })

def border(wb):
    return wb.add_format({
        'align':'center',
        'valign':'vcenter',
        'border':1
    })

def header(ws, wb):
    ws.merge_range("A1:A2", "NO", format(wb))
    ws.merge_range("B1:C2", "URAIAN", format(wb))
    
    date = ['0-5', '6-11', '12-24', '25-59']
    gender = ['L', 'P', 'G']

    counter = 3
    for index, i in enumerate(date):
        ws.merge_range(0, (index+1)*3, 0, (index+1)*3+2, i, format(wb))
        for j in gender:
            ws.write(1, counter, j, format(wb))
            counter += 1