import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Report, ReportType } from '../types'
import {
  createReport,
  createReportType,
  deleteReport,
  deleteReportType,
  fetchReportTypes,
  fetchReports,
  updateReport,
  updateReportType,
} from './reportApi'
import { filterPublished, writeSidebarCache } from './sidebarCache'

export const reportTypesKey = ['reportTypes']
export const reportsKey = ['reports']

const updateSidebarCache = (items: ReportType[]) => {
  writeSidebarCache(filterPublished(items))
}

export const useReportTypesQuery = () =>
  useQuery({
    queryKey: reportTypesKey,
    queryFn: fetchReportTypes,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
  })

export const useReportsQuery = () =>
  useQuery({
    queryKey: reportsKey,
    queryFn: () => fetchReports(),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  })

export const useReportTypeMutations = () => {
  const queryClient = useQueryClient()

  const create = useMutation({
    mutationFn: createReportType,
    onMutate: async (newType) => {
      await queryClient.cancelQueries({ queryKey: reportTypesKey })
      const previous = queryClient.getQueryData<ReportType[]>(reportTypesKey) ?? []
      const next = [...previous, newType]
      queryClient.setQueryData(reportTypesKey, next)
      updateSidebarCache(next)
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx?.previous) return
      queryClient.setQueryData(reportTypesKey, ctx.previous)
      updateSidebarCache(ctx.previous)
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<ReportType[]>(reportTypesKey, (current = []) => {
        const list = current ?? []
        const exists = list.some((item) => item.id === saved.id)
        const next = exists
          ? list.map((item) => (item.id === saved.id ? saved : item))
          : [...list.filter((item) => item.id !== saved.id), saved]
        updateSidebarCache(next)
        return next
      })
    },
  })

  const update = useMutation({
    mutationFn: updateReportType,
    onMutate: async (updatedType) => {
      await queryClient.cancelQueries({ queryKey: reportTypesKey })
      const previous = queryClient.getQueryData<ReportType[]>(reportTypesKey) ?? []
      const next = previous.map((item) => (item.id === updatedType.id ? updatedType : item))
      queryClient.setQueryData(reportTypesKey, next)
      updateSidebarCache(next)
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx?.previous) return
      queryClient.setQueryData(reportTypesKey, ctx.previous)
      updateSidebarCache(ctx.previous)
    },
    onSuccess: (saved) => {
      queryClient.setQueryData<ReportType[]>(reportTypesKey, (current = []) => {
        const list = current ?? []
        const next = list.map((item) => (item.id === saved.id ? saved : item))
        updateSidebarCache(next)
        return next
      })
    },
  })

  const remove = useMutation({
    mutationFn: deleteReportType,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: reportTypesKey })
      const previous = queryClient.getQueryData<ReportType[]>(reportTypesKey) ?? []
      const next = previous.filter((item) => item.id !== id)
      queryClient.setQueryData(reportTypesKey, next)
      queryClient.setQueryData(reportsKey, (current: Report[] | undefined) => {
        const list = current ?? []
        return list.filter((report) => report.reportTypeId !== id)
      })
      updateSidebarCache(next)
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx?.previous) return
      queryClient.setQueryData(reportTypesKey, ctx.previous)
      updateSidebarCache(ctx.previous)
    },
    onSuccess: (_result, id) => {
      queryClient.setQueryData<ReportType[]>(reportTypesKey, (current = []) => {
        const list = current ?? []
        const next = list.filter((item) => item.id !== id)
        updateSidebarCache(next)
        return next
      })
      queryClient.setQueryData<Report[]>(reportsKey, (current = []) => {
        const list = current ?? []
        return list.filter((report) => report.reportTypeId !== id)
      })
    },
  })

  return { create, update, remove }
}

export const useReportMutations = () => {
  const queryClient = useQueryClient()

  const create = useMutation({
    mutationFn: createReport,
    onSuccess: (saved) => {
      queryClient.setQueryData(reportsKey, (current: Report[] | undefined) => {
        const list = current ?? []
        return [...list, saved]
      })
    },
  })

  const update = useMutation({
    mutationFn: updateReport,
    onSuccess: (saved) => {
      queryClient.setQueryData(reportsKey, (current: Report[] | undefined) => {
        const list = current ?? []
        return list.map((item) => (item.id === saved.id ? saved : item))
      })
    },
  })

  const remove = useMutation({
    mutationFn: deleteReport,
    onSuccess: (_result, id) => {
      queryClient.setQueryData(reportsKey, (current: Report[] | undefined) => {
        const list = current ?? []
        return list.filter((item) => item.id !== id)
      })
    },
  })

  return { create, update, remove }
}
