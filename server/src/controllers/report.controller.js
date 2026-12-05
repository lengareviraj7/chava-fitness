import { reportingService } from '../services/reporting/reporting.service.js';
import { excelExportService } from '../services/reporting/excelExport.service.js';
import { sendSuccess } from '../utils/apiResponse.js';

export const reportController = {
  async getSales(req, res, next) {
    try {
      const { from, to, preset } = req.query;
      const data = await reportingService.getSalesReport({ from, to, preset });
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getGstr1(req, res, next) {
    try {
      const { from, to, preset } = req.query;
      const data = await reportingService.getGstr1Report({ from, to, preset });
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getStockValuation(req, res, next) {
    try {
      const data = await reportingService.getStockValuationReport();
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getProfitLoss(req, res, next) {
    try {
      if (req.user.role !== 'owner') {
        return res.status(403).json({
          success: false,
          error: { message: 'Owner permission required', code: 'FORBIDDEN' },
        });
      }
      const { from, to, preset } = req.query;
      const data = await reportingService.getProfitLossReport({ from, to, preset });
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getDuesAging(req, res, next) {
    try {
      const data = await reportingService.getDuesAgingReport();
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async getFastSlowMoving(req, res, next) {
    try {
      const data = await reportingService.getFastSlowMovingReport();
      return sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  },

  async exportAllExcel(req, res, next) {
    try {
      const { from, to, preset = 'all_time' } = req.query;
      const workbook = await excelExportService.buildAllReportsWorkbook({
        from,
        to,
        preset,
        userRole: req.user?.role || 'staff',
      });

      const dateSlug = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      const filename = `Chava_Fitness_All_Reports_${dateSlug}.xlsx`;

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  },
};
