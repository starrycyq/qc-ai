import { describe, test, expect, beforeEach } from 'vitest';
import { monitoringService } from '../src/utils/monitoring';

describe('监控服务', () => {
    beforeEach(() => {
        monitoringService.clearStats();
        monitoringService.clearErrorLogs();
        monitoringService.clearPerformanceHistory();
    });

    test('应该正确记录成功的执行', () => {
        monitoringService.recordExecution(true, 100);
        const stats = monitoringService.getStats();
        
        expect(stats.totalExecutions).toBe(1);
        expect(stats.successfulExecutions).toBe(1);
        expect(stats.failedExecutions).toBe(0);
        expect(stats.averageExecutionTime).toBe(100);
    });

    test('应该正确记录失败的执行', () => {
        const error = new Error('Test error');
        monitoringService.recordExecution(false, 50, error);
        const stats = monitoringService.getStats();
        
        expect(stats.totalExecutions).toBe(1);
        expect(stats.successfulExecutions).toBe(0);
        expect(stats.failedExecutions).toBe(1);
        expect(stats.averageExecutionTime).toBe(50);
    });

    test('应该正确计算平均执行时间', () => {
        monitoringService.recordExecution(true, 100);
        monitoringService.recordExecution(true, 200);
        monitoringService.recordExecution(true, 300);
        
        const stats = monitoringService.getStats();
        expect(stats.averageExecutionTime).toBe(200);
    });

    test('应该正确记录超时次数', () => {
        monitoringService.recordTimeout();
        monitoringService.recordTimeout();
        
        const stats = monitoringService.getStats();
        expect(stats.timeoutCount).toBe(2);
        // 注：专用方法不再递增 failedExecutions，由 recordExecution(false) 负责
    });

    test('应该正确记录内存超限次数', () => {
        monitoringService.recordMemoryLimit();
        monitoringService.recordMemoryLimit();
        monitoringService.recordMemoryLimit();
        
        const stats = monitoringService.getStats();
        expect(stats.memoryLimitCount).toBe(3);
    });

    test('应该正确记录安全违规次数', () => {
        monitoringService.recordSecurityViolation();
        
        const stats = monitoringService.getStats();
        expect(stats.securityViolationCount).toBe(1);
    });

    test('应该正确记录错误日志', () => {
        const error = new Error('Test error message');
        monitoringService.recordError(error, 'test code');
        
        const errors = monitoringService.getErrorLogs(10);
        expect(errors.length).toBe(1);
        expect(errors[0].message).toBe('Test error message');
        expect(errors[0].code).toBe('test code');
        expect(errors[0].errorType).toBe('Error');
    });

    test('应该正确限制错误日志数量', () => {
        for (let i = 0; i < 150; i++) {
            monitoringService.recordError(new Error(`Error ${i}`));
        }
        
        const errors = monitoringService.getErrorLogs(200);
        expect(errors.length).toBe(100);
    });

    test('应该正确确定错误严重程度', () => {
        const securityError = new Error('Security violation detected');
        monitoringService.recordError(securityError);
        
        const errors = monitoringService.getErrorLogs(1);
        expect(errors[0].severity).toBe('critical');
        
        monitoringService.clearErrorLogs();
        
        const timeoutError = new Error('Timeout exceeded');
        monitoringService.recordError(timeoutError);
        
        const errors2 = monitoringService.getErrorLogs(1);
        expect(errors2[0].severity).toBe('high');
        
        monitoringService.clearErrorLogs();
        
        const syntaxError = new Error('SyntaxError: Unexpected token');
        monitoringService.recordError(syntaxError);
        
        const errors3 = monitoringService.getErrorLogs(1);
        expect(errors3[0].severity).toBe('medium');
    });

    test('应该正确收集性能指标', () => {
        const metrics = monitoringService.collectPerformanceMetrics(5);
        
        expect(metrics.timestamp).toBeDefined();
        expect(metrics.cpuUsage).toBeGreaterThanOrEqual(0);
        expect(metrics.memoryUsage).toBeDefined();
        expect(metrics.memoryUsage.heapUsed).toBeGreaterThan(0);
        expect(metrics.memoryUsage.heapTotal).toBeGreaterThan(0);
        expect(metrics.uptime).toBeGreaterThanOrEqual(0);
        expect(metrics.activeConnections).toBe(5);
    });

    test('应该正确限制性能历史记录数量', () => {
        for (let i = 0; i < 70; i++) {
            monitoringService.collectPerformanceMetrics(i);
        }
        
        const history = monitoringService.getPerformanceHistory();
        expect(history.length).toBe(60);
    });

    test('应该正确获取系统健康状态', () => {
        const health = monitoringService.getSystemHealth();
        
        expect(health.status).toBeDefined();
        expect(['healthy', 'warning', 'critical']).toContain(health.status);
        expect(health.cpuUsage).toBeGreaterThanOrEqual(0);
        expect(health.memoryUsage).toBeGreaterThanOrEqual(0);
        expect(health.uptime).toBeGreaterThanOrEqual(0);
        expect(Array.isArray(health.recommendations)).toBe(true);
    });

    test('应该在失败率过高时给出警告', () => {
        // 需要至少10次执行，且失败数 > 成功数*2 才触发警告
        for (let i = 0; i < 8; i++) {
            monitoringService.recordExecution(false, 100);
        }
        monitoringService.recordExecution(true, 100);
        monitoringService.recordExecution(true, 100);

        const health = monitoringService.getSystemHealth();
        expect(health.recommendations.some(r => r.includes('失败率'))).toBe(true);
    });

    test('应该在超时次数过多时给出建议', () => {
        for (let i = 0; i < 15; i++) {
            monitoringService.recordTimeout();
        }
        
        const health = monitoringService.getSystemHealth();
        expect(health.recommendations.some(r => r.includes('超时'))).toBe(true);
    });

    test('应该在安全违规时给出建议', () => {
        monitoringService.recordSecurityViolation();
        
        const health = monitoringService.getSystemHealth();
        expect(health.recommendations.some(r => r.includes('安全'))).toBe(true);
    });

    test('应该正确清除统计数据', () => {
        monitoringService.recordExecution(true, 100);
        monitoringService.recordTimeout();
        monitoringService.recordMemoryLimit();
        monitoringService.recordSecurityViolation();
        
        monitoringService.clearStats();
        
        const stats = monitoringService.getStats();
        expect(stats.totalExecutions).toBe(0);
        expect(stats.successfulExecutions).toBe(0);
        expect(stats.failedExecutions).toBe(0);
        expect(stats.timeoutCount).toBe(0);
        expect(stats.memoryLimitCount).toBe(0);
        expect(stats.securityViolationCount).toBe(0);
    });

    test('应该正确清除错误日志', () => {
        monitoringService.recordError(new Error('Test error'));
        monitoringService.recordError(new Error('Another error'));
        
        monitoringService.clearErrorLogs();
        
        const errors = monitoringService.getErrorLogs(10);
        expect(errors.length).toBe(0);
    });

    test('应该正确清除性能历史', () => {
        monitoringService.collectPerformanceMetrics(1);
        monitoringService.collectPerformanceMetrics(2);
        
        monitoringService.clearPerformanceHistory();
        
        const history = monitoringService.getPerformanceHistory();
        expect(history.length).toBe(0);
    });

    test('错误日志应该按时间倒序排列', async () => {
        monitoringService.recordError(new Error('First error'));
        await new Promise(resolve => setTimeout(resolve, 10));
        monitoringService.recordError(new Error('Second error'));
        await new Promise(resolve => setTimeout(resolve, 10));
        monitoringService.recordError(new Error('Third error'));
        
        const errors = monitoringService.getErrorLogs(10);
        expect(errors[0].message).toBe('Third error');
        expect(errors[1].message).toBe('Second error');
        expect(errors[2].message).toBe('First error');
    });
});
